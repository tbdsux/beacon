package server

import (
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
