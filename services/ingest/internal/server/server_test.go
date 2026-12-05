package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"
	"time"
)

func TestIPLimiter(t *testing.T) {
	l := newIPLimiter(1, 2, 100)
	ip := netip.MustParseAddr("192.0.2.1")
	now := time.Now()

	for i, want := range []bool{true, true, false} {
		if got := l.allow(ip, now); got != want {
			t.Fatalf("call %d: got %v, want %v (burst of 2)", i, got, want)
		}
	}

	if !l.allow(netip.MustParseAddr("192.0.2.2"), now) {
		t.Fatal("limits must be per IP")
	}

	if !l.allow(ip, now.Add(time.Second)) {
		t.Fatal("token must refill")
	}

	l.allow(netip.MustParseAddr("192.0.2.3"), now.Add(5*time.Minute))

	if _, ok := l.entries[ip]; ok {
		t.Fatal("idle entries must be swept")
	}
}

func TestIPLimiterIPv6AndCap(t *testing.T) {
	l := newIPLimiter(1, 1, 3)
	now := time.Now()

	if !l.allow(netip.MustParseAddr("2001:db8::1"), now) || l.allow(netip.MustParseAddr("2001:db8::ffff:2"), now) {
		t.Fatal("addresses in one /64 must share a bucket")
	}

	if !l.allow(netip.MustParseAddr("2001:db8:0:1::1"), now) {
		t.Fatal("another /64 must get its own bucket")
	}

	for i := range 10 {
		l.allow(netip.AddrFrom4([4]byte{198, 51, 100, byte(i)}), now)
	}

	if len(l.entries) > 3 {
		t.Fatalf("limiter holds %d entries, cap is 3", len(l.entries))
	}
}

func TestKeyRateLimit(t *testing.T) {
	visitor := byte(0)
	srv := New(Deps{
		Prefix: "/x",
		Ingest: func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusAccepted) },
		// Every request claims a new visitor IP through the same key.
		Limits: func(*http.Request) (netip.Addr, string) {
			visitor++

			return netip.AddrFrom4([4]byte{198, 51, 100, visitor}), "key-1"
		},
		RateLimit: 20, RateBurst: 60, KeyRateLimit: 1,
	})
	codes := []int{}

	for range 4 {
		rec := httptest.NewRecorder()
		srv.Handler.ServeHTTP(rec, httptest.NewRequestWithContext(context.Background(), http.MethodPost, "/x/e", nil))
		codes = append(codes, rec.Code)
	}

	// A burst of three times the per-second limit, then 429 however many visitors the key reports.
	if codes[2] != http.StatusAccepted || codes[3] != http.StatusTooManyRequests {
		t.Fatalf("got %v, want three 202s then 429", codes)
	}
}

func TestRateLimitBuckets(t *testing.T) {
	// Each case sets a tiny limit on the bucket the request must not use and plenty on the other.
	cases := []struct {
		name                string
		ip                  func(i byte) netip.Addr
		key                 string
		perIP, perKeyPerSec int
	}{
		// Proxied without a visitor IP: the key alone, not one shared bucket of the zero address.
		{"unknown visitor", func(byte) netip.Addr { return netip.Addr{} }, "key-1", 1, 100},
		// Not proxied: the key's ceiling does not apply.
		{"no key", func(i byte) netip.Addr { return netip.AddrFrom4([4]byte{198, 51, 100, i}) }, "", 100, 1},
	}

	for _, tc := range cases {
		i := byte(0)
		srv := New(Deps{
			Prefix: "/x",
			Ingest: func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusAccepted) },
			Limits: func(*http.Request) (netip.Addr, string) {
				i++

				return tc.ip(i), tc.key
			},
			RateLimit: tc.perIP, RateBurst: tc.perIP, KeyRateLimit: tc.perKeyPerSec,
		})

		for n := range 5 {
			rec := httptest.NewRecorder()
			srv.Handler.ServeHTTP(rec, httptest.NewRequestWithContext(context.Background(), http.MethodPost, "/x/e", nil))

			if rec.Code != http.StatusAccepted {
				t.Fatalf("%s: request %d got %d, want 202", tc.name, n+1, rec.Code)
			}
		}
	}
}
