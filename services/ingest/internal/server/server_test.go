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

func TestProxyLimiter(t *testing.T) {
	start := time.Now()
	addr := netip.MustParseAddr
	// allowed counts how many of n requests from ip through key pass, at a time after start.
	allowed := func(l proxyLimiter, after time.Duration, ip netip.Addr, key string, n int) int {
		count := 0

		for range n {
			if l.allow(ip, key, start.Add(after)) {
				count++
			}
		}

		return count
	}

	// Visitors get 1/s with bursts of 2, groups (a tenth of the ceiling) 1/s with bursts of 3, keys
	// 10/s with bursts of 30.
	l := newProxyLimiter(1, 2, 10)

	if got := allowed(l, 0, addr("198.51.100.1"), "k", 3); got != 2 {
		t.Fatalf("an IPv4 visitor must have its own bucket: %d of 3 allowed, want 2", got)
	}

	if got := allowed(l, 0, addr("2001:db8:0:1200::1"), "k", 1) + allowed(l, 0, addr("2001:db8:0:12ff::9"), "k", 2); got != 2 {
		t.Fatalf("a /56 must be one visitor: %d of 3 allowed, want 2", got)
	}

	if allowed(l, 0, addr("198.51.100.1"), "other", 1) != 1 || allowed(l, 0, addr("2001:db8:0:1234::1"), "other", 1) != 1 {
		t.Fatal("one key's requests must not spend the visitor buckets of another")
	}

	// Two more /56s in that /48 use up its group, which then refills at a tenth of the ceiling.
	if got := allowed(l, 0, addr("2001:db8:0:1300::1"), "k", 1) + allowed(l, 0, addr("2001:db8:0:1400::1"), "k", 1); got != 1 {
		t.Fatalf("a /48 must get a tenth of the ceiling: %d of 2 allowed, want 1", got)
	}

	refilled := 0

	for _, ip := range []string{"2001:db8:0:1600::1", "2001:db8:0:1700::1", "2001:db8:0:1800::1"} {
		refilled += allowed(l, time.Second, addr(ip), "k", 1)
	}

	if refilled != 1 {
		t.Fatalf("a /48's group must refill at a tenth of the ceiling: %d of 3 allowed a second later, want 1", refilled)
	}

	if allowed(l, time.Second, addr("2001:db8:1::1"), "k", 1) != 1 || allowed(l, time.Second, addr("2001:db8:0:1500::1"), "other", 1) != 1 {
		t.Fatal("another /48, or the same /48 through another key, must have its own group")
	}

	if got := allowed(l, time.Second, netip.Addr{}, "k", 4); got != 3 {
		t.Fatalf("visitors with no IP must share a tenth of the ceiling: %d of 4 allowed, want 3", got)
	}

	if allowed(l, time.Second, netip.Addr{}, "other", 1) != 1 || allowed(l, time.Second, addr("198.51.100.2"), "k", 1) != 1 {
		t.Fatal("no-IP visitors of one key must leave other keys and visitors with an IP alone")
	}

	// Visitors with no IP still count toward the ceiling, and IPv4 visitors get no group.
	l = newProxyLimiter(1, 1, 10)
	allowed(l, 0, netip.Addr{}, "k", 3)

	ipv4 := 0

	for i := range 40 {
		ipv4 += allowed(l, 0, netip.AddrFrom4([4]byte{198, 51, 100, byte(i)}), "k", 1)
	}

	if ipv4 != 27 {
		t.Fatalf("one /24 of IPv4 visitors got %d of the ceiling's 30, want the 27 left by the no-IP visitors", ipv4)
	}

	// IPv6 visitors count toward it too, however many /48s they come from.
	l = newProxyLimiter(1, 1, 10)

	ipv6 := 0

	for i := range 40 {
		ipv6 += allowed(l, 0, netip.AddrFrom16([16]byte{0x20, 0x01, 0x0d, 0xb8, 0, byte(i)}), "k", 1)
	}

	if ipv6 != 30 {
		t.Fatalf("IPv6 visitors from 40 /48s got %d through a ceiling of 30, want 30", ipv6)
	}
}

func TestRateLimitBuckets(t *testing.T) {
	addr := netip.MustParseAddr

	type limits struct {
		ip  netip.Addr
		key string
	}
	// Each case sends requests that would share a bucket of one if they were wrongly counted together,
	// so every one must pass. (A refill between requests could hide a bug but never fails this test.)
	cases := []struct {
		name          string
		requests      []limits
		perIP, perKey int
	}{
		{"proxied visitors with no IP, not the zero address's bucket", []limits{{key: "k"}, {key: "k"}}, 1, 1000},
		// The key bucket's burst is 3, so the fourth request would be refused if it applied.
		{"direct clients, without the key's ceiling", []limits{
			{ip: addr("198.51.100.1")}, {ip: addr("198.51.100.2")}, {ip: addr("198.51.100.3")}, {ip: addr("198.51.100.4")},
		}, 1, 1},
		{"a proxied visitor apart from a direct client in its /64", []limits{
			{ip: addr("2001:db8::1")}, {ip: addr("2001:db8::2"), key: "k"},
		}, 1, 1000},
		{"proxied visitors in different /56s", []limits{
			{ip: addr("2001:db8:0:100::1"), key: "k"}, {ip: addr("2001:db8:0:200::1"), key: "k"},
		}, 1, 1000},
	}

	for _, tc := range cases {
		next := 0
		srv := New(Deps{
			Prefix: "/x",
			Ingest: func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusAccepted) },
			Limits: func(*http.Request) (netip.Addr, string) {
				l := tc.requests[next]
				next++

				return l.ip, l.key
			},
			RateLimit: tc.perIP, RateBurst: tc.perIP, KeyRateLimit: tc.perKey,
		})

		for n := range tc.requests {
			rec := httptest.NewRecorder()
			srv.Handler.ServeHTTP(rec, httptest.NewRequestWithContext(context.Background(), http.MethodPost, "/x/e", nil))

			if rec.Code != http.StatusAccepted {
				t.Fatalf("%s: request %d got %d, want 202", tc.name, n+1, rec.Code)
			}
		}
	}
}

func TestRateLimited(t *testing.T) {
	srv := New(Deps{
		Prefix: "/x",
		Ingest: func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusAccepted) },
		// No visitor IP through a key with a ceiling of 1/s: the group's tenth refills every 10 s.
		Limits:    func(*http.Request) (netip.Addr, string) { return netip.Addr{}, "k" },
		RateLimit: 20, RateBurst: 60, KeyRateLimit: 1,
	})
	codes := []int{}

	var last *httptest.ResponseRecorder

	for range 2 {
		last = httptest.NewRecorder()
		srv.Handler.ServeHTTP(last, httptest.NewRequestWithContext(context.Background(), http.MethodPost, "/x/e", nil))
		codes = append(codes, last.Code)
	}

	if codes[0] != http.StatusAccepted || codes[1] != http.StatusTooManyRequests {
		t.Fatalf("got %v, want 202 then 429", codes)
	}

	if last.Header().Get("Retry-After") != "1" || last.Header().Get("Access-Control-Allow-Origin") != "*" {
		t.Fatalf("429 must say when to retry and be readable cross-origin: %v", last.Header())
	}
}
