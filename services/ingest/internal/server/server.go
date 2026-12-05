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
	// Limits names what a request counts against: the client's IP and "", or for a request from a
	// first-party proxy the visitor's IP (zero when the proxy could not tell) and the API key it came through.
	Limits  func(*http.Request) (netip.Addr, string)
	Ready   func(ctx context.Context) bool
	Metrics func() any
	// RateLimit is requests per second per client (IPv6 per /64), or per visitor through each API
	// key's proxy (IPv6 per /56), with bursts up to RateBurst.
	RateLimit int
	RateBurst int
	// KeyRateLimit is requests per second through one API key's proxy in all, however many visitors
	// it speaks for, with bursts up to three times that. One IPv6 /48, and the visitors whose IP the
	// proxy could not tell, get a tenth of it each.
	KeyRateLimit int
}

// New builds the server. Health and metrics endpoints live outside the prefix, so Nginx never exposes them.
func New(d Deps) *http.Server {
	limiter := newIPLimiter(float64(d.RateLimit), d.RateBurst, maxLimiterEntries)
	proxied := newProxyLimiter(d.RateLimit, d.RateBurst, d.KeyRateLimit)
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
		var allowed bool

		if ip, key := d.Limits(r); key == "" {
			allowed = limiter.allow(ip, time.Now())
		} else {
			allowed = proxied.allow(ip, key, time.Now())
		}

		if !allowed {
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

// maxLimiterEntries bounds each limiter's memory (~200 B per entry, ~20 MB) against floods of distinct addresses.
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
		ip = network(ip, 64)
	}

	return l.limiter.allow(ip, now)
}

// proxyLimiter limits requests from first-party proxies, each of which speaks for many visitors.
// Every bucket belongs to one API key: the key holder chooses the visitor IP, so one key's traffic
// must never spend the buckets of another key's visitors.
type proxyLimiter struct {
	// visitors has a bucket per visitor, IPv6 per /56 (the usual home network), apart from direct
	// clients' buckets, which group IPv6 per /64.
	visitors *limiter[keyNetwork]
	// groups gives each IPv6 /48 a tenth of the key's ceiling, so one network cannot use it all up
	// through its 256 /56s. So do the visitors with no known IP, who cannot be told apart. IPv4 gets
	// no group: a carrier's NAT puts thousands of users behind few addresses.
	groups *limiter[keyNetwork]
	// keys is the ceiling per API key.
	keys *limiter[string]
}

// keyNetwork is a visitor or network seen through one API key; network is zero for the visitors
// whose IP the proxy could not tell.
type keyNetwork struct {
	key     string
	network netip.Addr
}

func newProxyLimiter(perSecond, burst, keyPerSecond int) proxyLimiter {
	// Capped so an absurd setting cannot overflow the burst into a negative (deny-all) one.
	keyBurst := 3 * min(keyPerSecond, math.MaxInt/3)

	return proxyLimiter{
		visitors: newLimiter[keyNetwork](float64(perSecond), burst, maxLimiterEntries),
		groups:   newLimiter[keyNetwork](float64(keyPerSecond)/10, max(1, keyBurst/10), maxLimiterEntries),
		keys:     newLimiter[string](float64(keyPerSecond), keyBurst, maxLimiterEntries),
	}
}

// allow checks the visitor's bucket, then its group's, then the key's.
func (l proxyLimiter) allow(ip netip.Addr, key string, now time.Time) bool {
	switch {
	case ip.Is4():
		return l.visitors.allow(keyNetwork{key: key, network: ip}, now) && l.keys.allow(key, now)
	case ip.Is6():
		return l.visitors.allow(keyNetwork{key: key, network: network(ip, 56)}, now) &&
			l.groups.allow(keyNetwork{key: key, network: network(ip, 48)}, now) &&
			l.keys.allow(key, now)
	default:
		return l.groups.allow(keyNetwork{key: key}, now) && l.keys.allow(key, now)
	}
}

// network is the first address of ip's IPv6 network of the given size.
func network(ip netip.Addr, bits int) netip.Addr {
	p, _ := ip.Prefix(bits) // cannot fail: bits fits every IPv6 address

	return p.Addr()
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
