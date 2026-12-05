package handler

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"
	"time"

	"beacon/ingest/internal/cache"
	"beacon/ingest/internal/clickhouse"
	"beacon/ingest/internal/ingest"
	"beacon/ingest/internal/privacy"
)

type sink[T any] struct{ n int }

func (s *sink[T]) Enqueue(T) bool {
	s.n++

	return true
}

func TestRoutes(t *testing.T) {
	snap := &cache.Snapshot{
		SaltMode: "monthly",
		Routes:   cache.Routes{Script: "s.js", Event: "e", PrevScript: "old.js", PrevEvent: "collect", AcceptPrev: true},
		Websites: map[string]*cache.Website{"site": {ID: "site", Domain: "example.com"}},
		Keys:     map[string]*cache.APIKey{keyHash("bcn_proxy"): {ID: "k", Websites: map[string]struct{}{"site": {}}}},
	}
	events := &sink[clickhouse.EventRow]{}
	svc := &ingest.Service{
		Snapshot: func() *cache.Snapshot { return snap },
		Hasher:   privacy.NewHasher([]byte("test-secret-0123456789")),
		Events:   events,
		Vitals:   &sink[clickhouse.VitalRow]{},
	}
	h := New("/x", svc, svc.Snapshot, ClientIP("X-Real-IP", nil))
	h.script = []byte(`fetch("__BEACON_EVENT_PATH__")`)
	pageview := `{"website":"site","type":"pageview","url":"https://example.com/"}`

	cases := []struct {
		method, path, body string
		header             http.Header
		want               int
	}{
		{http.MethodGet, "/x/s.js", "", nil, http.StatusOK},
		{http.MethodGet, "/x/old.js", "", nil, http.StatusOK},
		{http.MethodGet, "/x/nope.js", "", nil, http.StatusNotFound},
		{http.MethodOptions, "/x/e", "", nil, http.StatusNoContent},
		{http.MethodPost, "/x/e", pageview, nil, http.StatusAccepted},
		{http.MethodPost, "/x/collect", `{"website":"site","type":"pageview","url":"https://example.com/a"}`, nil, http.StatusAccepted},
		{http.MethodPost, "/x/e", `{"website":"site","type":"pageview","url":"https://evil.com/"}`, nil, http.StatusForbidden},
		{http.MethodPost, "/x/e", `not json`, nil, http.StatusBadRequest},
		{http.MethodPost, "/x/e", `{"website":"site"} trailing`, nil, http.StatusBadRequest},
		{http.MethodPost, "/x/e", `{"website":"` + strings.Repeat("a", 20<<10) + `"}`, nil, http.StatusRequestEntityTooLarge},
		{http.MethodPost, "/x/e", pageview, http.Header{"Origin": {"https://evil.com"}}, http.StatusForbidden},
		{http.MethodPost, "/x/e", pageview, http.Header{"Origin": {"null"}}, http.StatusForbidden},
		{http.MethodPost, "/x/e", pageview, http.Header{"Origin": {"https://www.example.com"}}, http.StatusAccepted},
		{http.MethodPost, "/x/e", pageview, http.Header{"Authorization": {"Basic Zm9vOmJhcg=="}}, http.StatusUnauthorized},
		{http.MethodPost, "/x/e", pageview, http.Header{"Authorization": {"bearer bcn_unknown"}}, http.StatusUnauthorized},
		// Proxied: browser rules still apply, so a foreign Origin is refused even with a valid key.
		{http.MethodPost, "/x/e", pageview, http.Header{"Authorization": {"Bearer bcn_proxy"}, ProxyHeader: {"203.0.113.7"}}, http.StatusAccepted},
		{http.MethodPost, "/x/e", pageview, http.Header{"Authorization": {"Bearer bcn_proxy"}, ProxyHeader: {"203.0.113.7"}, "Origin": {"https://evil.com"}}, http.StatusForbidden},
	}

	for _, tc := range cases {
		req := httptest.NewRequestWithContext(context.Background(), tc.method, tc.path, strings.NewReader(tc.body))
		req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")

		for k, v := range tc.header {
			req.Header[k] = v
		}

		rec := httptest.NewRecorder()

		h.Prefixed(rec, req)

		if rec.Code != tc.want {
			t.Errorf("%s %s: got %d, want %d", tc.method, tc.path, rec.Code, tc.want)
		}

		if tc.path == "/x/old.js" && rec.Body.String() != `fetch("e")` {
			t.Errorf("script must embed the current event path, got %q", rec.Body.String())
		}
	}

	if events.n != 4 {
		t.Fatalf("enqueued %d events, want 4", events.n)
	}
}

func TestScriptCaching(t *testing.T) {
	snap := &cache.Snapshot{Routes: cache.Routes{Script: "s.js", Event: "e"}}
	h := New("/x", nil, func() *cache.Snapshot { return snap }, ClientIP("", nil))
	h.script = []byte(`fetch("__BEACON_EVENT_PATH__")`)

	get := func(header http.Header) *httptest.ResponseRecorder {
		req := httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/x/s.js", nil)
		req.Header = header
		rec := httptest.NewRecorder()

		h.Prefixed(rec, req)

		return rec
	}

	first := get(http.Header{})
	etag := first.Header().Get("ETag")

	if first.Code != http.StatusOK || etag == "" {
		t.Fatalf("got %d with ETag %q", first.Code, etag)
	}

	if rec := get(http.Header{"If-None-Match": {etag}}); rec.Code != http.StatusNotModified {
		t.Fatalf("revalidation: got %d, want 304", rec.Code)
	}

	snap.Routes.Event = `e"+alert(1)+"`

	if rec := get(http.Header{}); rec.Code != http.StatusServiceUnavailable || strings.Contains(rec.Body.String(), "alert") {
		t.Fatalf("an event path outside the path-segment charset must not be served: %d %q", rec.Code, rec.Body.String())
	}
}

func TestClientIP(t *testing.T) {
	proxies := []netip.Prefix{netip.MustParsePrefix("10.0.0.0/8")}
	cases := []struct {
		name, header, peer, xff, want string
	}{
		{"no header configured", "", "192.0.2.1:1234", "203.0.113.5", "192.0.2.1"},
		{"untrusted peer cannot spoof", "X-Forwarded-For", "192.0.2.1:1234", "203.0.113.5", "192.0.2.1"},
		{"trusted proxy", "X-Forwarded-For", "10.0.0.2:1234", "203.0.113.5", "203.0.113.5"},
		{"spoofed leftmost hop ignored", "X-Forwarded-For", "10.0.0.2:1234", "1.1.1.1, 203.0.113.5", "203.0.113.5"},
		{"trusted hops skipped", "X-Forwarded-For", "10.0.0.2:1234", "1.1.1.1, 203.0.113.5, 10.0.0.9", "203.0.113.5"},
		{"garbage stops the walk", "X-Forwarded-For", "10.0.0.2:1234", "203.0.113.5, junk", "10.0.0.2"},
		{"missing header", "X-Forwarded-For", "10.0.0.2:1234", "", "10.0.0.2"},
		{"mapped peer", "X-Forwarded-For", "[::ffff:10.0.0.2]:1234", "203.0.113.5", "203.0.113.5"},
	}

	for _, tc := range cases {
		req := httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/", nil)
		req.RemoteAddr = tc.peer

		if tc.xff != "" {
			req.Header.Set("X-Forwarded-For", tc.xff)
		}

		if got := ClientIP(tc.header, proxies)(req).String(); got != tc.want {
			t.Errorf("%s: got %s, want %s", tc.name, got, tc.want)
		}
	}
}

func keyHash(token string) string {
	digest := sha256.Sum256([]byte(token))

	return hex.EncodeToString(digest[:])
}

func TestProxied(t *testing.T) {
	expired := time.Now().Add(-time.Hour)
	site := map[string]struct{}{"site": {}}
	snap := &cache.Snapshot{Keys: map[string]*cache.APIKey{
		keyHash("bcn_proxy"):   {ID: "k", Websites: site},
		keyHash("bcn_expired"): {ID: "old", Websites: site, ExpiresAt: &expired},
		keyHash("bcn_nosites"): {ID: "none", Websites: map[string]struct{}{}},
	}}
	h := New("/x", nil, func() *cache.Snapshot { return snap }, ClientIP("", nil))
	cases := []struct {
		name, auth, forwarded, wantIP, wantLimit, wantKey string
		proxied                                           bool
	}{
		{"not proxied", "Bearer bcn_proxy", "", "invalid IP", "192.0.2.1", "", false},
		{"ipv4", "Bearer bcn_proxy", "203.0.113.7", "203.0.113.7", "203.0.113.7", "k", true},
		{"ipv6", "Bearer bcn_proxy", " 2001:db8::1 ", "2001:db8::1", "2001:db8::", "k", true},
		// One customer's /48 is one visitor bucket, so it cannot open many and drain the key's ceiling.
		{"ipv6 per /48", "Bearer bcn_proxy", "2001:db8:1:ff::9", "2001:db8:1:ff::9", "2001:db8:1::", "k", true},
		{"mapped", "Bearer bcn_proxy", "::ffff:203.0.113.7", "203.0.113.7", "203.0.113.7", "k", true},
		{"with port", "Bearer bcn_proxy", "203.0.113.7:51234", "203.0.113.7", "203.0.113.7", "k", true},
		{"ipv6 with port", "Bearer bcn_proxy", "[2001:db8::1]:443", "2001:db8::1", "2001:db8::", "k", true},
		// No visitor IP: the key's ceiling alone, not the proxy's own address shared by every visitor.
		{"unknown", "Bearer bcn_proxy", "unknown", "invalid IP", "invalid IP", "k", true},
		{"unknown key", "Bearer bcn_other", "203.0.113.7", "203.0.113.7", "192.0.2.1", "", true},
		{"expired key", "Bearer bcn_expired", "203.0.113.7", "203.0.113.7", "192.0.2.1", "", true},
		{"key without sites", "Bearer bcn_nosites", "203.0.113.7", "203.0.113.7", "192.0.2.1", "", true},
		{"no key", "", "203.0.113.7", "203.0.113.7", "192.0.2.1", "", true},
	}

	for _, tc := range cases {
		req := httptest.NewRequestWithContext(context.Background(), http.MethodPost, "/x/e", nil)
		req.RemoteAddr = "192.0.2.1:1234"

		if tc.auth != "" {
			req.Header.Set("Authorization", tc.auth)
		}

		if tc.forwarded != "" {
			req.Header.Set(ProxyHeader, tc.forwarded)
		}

		ip, proxied := proxiedFor(req)

		if proxied != tc.proxied || ip.String() != tc.wantIP {
			t.Errorf("%s: proxiedFor = %s, %v; want %s, %v", tc.name, ip, proxied, tc.wantIP, tc.proxied)
		}

		// One proxy speaks for many visitors: only a live key gets the visitor's own bucket, and its own.
		if ip, key := h.Limits(req); ip.String() != tc.wantLimit || key != tc.wantKey {
			t.Errorf("%s: Limits = %s, %q; want %s, %q", tc.name, ip, key, tc.wantLimit, tc.wantKey)
		}
	}
}
