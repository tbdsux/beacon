package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"strings"
	"testing"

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

	if events.n != 3 {
		t.Fatalf("enqueued %d events, want 3", events.n)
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
