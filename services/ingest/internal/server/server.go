// Package server wires the HTTP mux, middleware and timeouts.
package server

import (
	"context"
	"encoding/json"
	"math"
	"net/http"
	"net/netip"
	"sync"
	"time"

	"golang.org/x/time/rate"
)

type Deps struct {
	Addr   string
	Prefix string
	Ingest http.HandlerFunc
	// Limits names what a request counts against: a client IP, and for a proxied request the API key
	// it came through ("" otherwise). A proxied request with no visitor IP counts against its key alone.
	Limits  func(*http.Request) (netip.Addr, string)
	Ready   func(ctx context.Context) bool
	Metrics func() any
	// RateLimit is requests per second per client (IPv6 per /64), with bursts up to RateBurst.
	RateLimit int
	RateBurst int
	// KeyRateLimit is requests per second through one API key's proxy in all, however many visitors
	// it speaks for, with bursts up to three times that.
	KeyRateLimit int
}

// New builds the server. Health and metrics endpoints live outside the prefix, so Nginx never exposes them.
func New(d Deps) *http.Server {
	limiter := newIPLimiter(float64(d.RateLimit), d.RateBurst, maxLimiterEntries)
	// Capped so an absurd setting cannot overflow the burst into a negative (deny-all) one.
	keyLimiter := newLimiter[string](float64(d.KeyRateLimit), 3*min(d.KeyRateLimit, math.MaxInt/3), maxLimiterEntries)
	mux := http.NewServeMux()

	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()

		if !d.Ready(ctx) {
			w.WriteHeader(http.StatusServiceUnavailable)

			return
		}

		w.WriteHeader(http.StatusOK)
	})
	mux.HandleFunc("GET /metrics", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(d.Metrics())
	})
	mux.HandleFunc(d.Prefix+"/", func(w http.ResponseWriter, r *http.Request) {
		ip, key := d.Limits(r)
		now := time.Now()

		ipLimited := key == "" || ip.IsValid()

		if (ipLimited && !limiter.allow(ip, now)) || (key != "" && !keyLimiter.allow(key, now)) {
			w.Header().Set("Access-Control-Allow-Origin", "*")
			w.Header().Set("Retry-After", "1")
			http.Error(w, "rate limited", http.StatusTooManyRequests)

			return
		}

		d.Ingest(w, r)
	})

	return &http.Server{
		Addr:              d.Addr,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
}

// maxLimiterEntries bounds limiter memory (~200 B per entry, ~20 MB total) against floods of distinct addresses.
const maxLimiterEntries = 100_000

// limiter is a token bucket per key; idle entries are swept once a minute.
type limiter[K comparable] struct {
	mu         sync.Mutex
	perSecond  rate.Limit
	burst      int
	maxEntries int
	entries    map[K]*limiterEntry
	lastSweep  time.Time
}

type limiterEntry struct {
	limiter *rate.Limiter
	seen    time.Time
}

func newLimiter[K comparable](perSecond float64, burst, maxEntries int) *limiter[K] {
	return &limiter[K]{
		perSecond: rate.Limit(perSecond), burst: burst, maxEntries: maxEntries, entries: map[K]*limiterEntry{},
	}
}

// ipLimiter is a limiter per client IP.
type ipLimiter struct{ *limiter[netip.Addr] }

func newIPLimiter(perSecond float64, burst, maxEntries int) ipLimiter {
	return ipLimiter{newLimiter[netip.Addr](perSecond, burst, maxEntries)}
}

func (l ipLimiter) allow(ip netip.Addr, now time.Time) bool {
	// One IPv6 subscriber usually holds a whole /64, so it gets one bucket.
	if ip.Is6() {
		p, _ := ip.Prefix(64) // cannot fail: 64 fits every IPv6 address
		ip = p.Addr()
	}

	return l.limiter.allow(ip, now)
}

func (l *limiter[K]) allow(key K, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	if now.Sub(l.lastSweep) > time.Minute {
		for k, e := range l.entries {
			if now.Sub(e.seen) > 3*time.Minute {
				delete(l.entries, k)
			}
		}

		l.lastSweep = now
	}

	e, ok := l.entries[key]
	if !ok {
		// Still full after the sweep: forget an arbitrary bucket. That client gets a fresh burst, no lockout.
		if len(l.entries) >= l.maxEntries {
			for k := range l.entries {
				delete(l.entries, k)

				break
			}
		}

		e = &limiterEntry{limiter: rate.NewLimiter(l.perSecond, l.burst)}
		l.entries[key] = e
	}

	e.seen = now

	return e.limiter.AllowN(now, 1)
}
