package cache

import (
	"net/netip"
	"testing"
	"time"
)

func TestWebsiteRules(t *testing.T) {
	w := &Website{
		Domain:        "example.com",
		ExcludedPaths: []string{"/admin/*", "/health"},
		ExcludedIPs:   parsePrefixes([]string{"10.0.0.0/8", "203.0.113.7", "bogus", "::ffff:192.168.0.0/112"}),
	}

	for host, want := range map[string]bool{
		"example.com": true, "www.example.com": true, "EXAMPLE.com.": true,
		"evil-example.com": false, "example.com.evil.io": false, "": false, "a..example.com": false, ".example.com": false,
	} {
		if got := w.AllowsHost(host); got != want {
			t.Errorf("AllowsHost(%q) = %v, want %v", host, got, want)
		}
	}

	w.AllowedHostnames = []string{"app.test", "docs.test."}

	if w.AllowsHost("example.com") || !w.AllowsHost("app.test") {
		t.Error("explicit hostnames must replace the domain default")
	}

	if !w.AllowsHost("docs.test") {
		t.Error("a configured trailing dot must not block its hostname")
	}

	for path, want := range map[string]bool{"/admin/users": true, "/admin/": true, "/health": true, "/healthz": false, "/": false} {
		if got := w.ExcludesPath(path); got != want {
			t.Errorf("ExcludesPath(%q) = %v, want %v", path, got, want)
		}
	}

	for ip, want := range map[string]bool{"10.1.2.3": true, "203.0.113.7": true, "203.0.113.8": false, "192.168.4.4": true} {
		if got := w.ExcludesIP(netip.MustParseAddr(ip)); got != want {
			t.Errorf("ExcludesIP(%q) = %v, want %v", ip, got, want)
		}
	}
}

func TestAPIKeyAndRoutes(t *testing.T) {
	past := time.Now().Add(-time.Hour)
	key := &APIKey{Websites: map[string]struct{}{"a": {}}}

	if !key.Allows("a", time.Now()) || key.Allows("b", time.Now()) {
		t.Error("scoped key must only allow its websites")
	}

	key.ExpiresAt = &past

	if key.Allows("a", time.Now()) {
		t.Error("expired key must be rejected")
	}

	r := Routes{Script: "s.js", Event: "e", PrevScript: "old.js", PrevEvent: "", AcceptPrev: true}

	if !r.IsScript("old.js") || r.IsEvent("") || !r.IsEvent("e") {
		t.Error("previous-path alias mismatch")
	}

	r.AcceptPrev = false

	if r.IsScript("old.js") {
		t.Error("alias must be disabled when AcceptPrev is false")
	}
}
