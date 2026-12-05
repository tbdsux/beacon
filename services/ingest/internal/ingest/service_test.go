package ingest

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/netip"
	"testing"
	"time"

	"beacon/ingest/internal/cache"
	"beacon/ingest/internal/clickhouse"
	"beacon/ingest/internal/privacy"
)

const (
	siteID   = "6f9619ff-8b86-d011-b42d-00cf4fc964ff"
	chromeUA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
	apiKey   = "bcn_testkey"
)

type sink[T any] struct{ rows []T }

func (s *sink[T]) Enqueue(row T) bool {
	s.rows = append(s.rows, row)

	return true
}

func newService() (*Service, *sink[clickhouse.EventRow], *sink[clickhouse.VitalRow]) {
	digest := sha256.Sum256([]byte(apiKey))
	snap := &cache.Snapshot{
		SaltMode: "monthly",
		Websites: map[string]*cache.Website{siteID: {
			ID: siteID, Domain: "example.com", ExcludedPaths: []string{"/admin/*"},
			TrackWebVitals: true, RespectDNT: true,
		}},
		Keys: map[string]*cache.APIKey{hex.EncodeToString(digest[:]): {
			ID: "key-1", Websites: map[string]struct{}{siteID: {}},
		}},
	}
	events, vitals := &sink[clickhouse.EventRow]{}, &sink[clickhouse.VitalRow]{}

	return &Service{
		Snapshot: func() *cache.Snapshot { return snap },
		Hasher:   privacy.NewHasher([]byte("test-secret-0123456789")),
		Events:   events,
		Vitals:   vitals,
	}, events, vitals
}

func browserRequest(p Payload) Request {
	p.Website = siteID

	return Request{
		Payload:   p,
		ClientIP:  netip.MustParseAddr("198.51.100.4"),
		UserAgent: chromeUA,
		Now:       time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC),
	}
}

func TestPageview(t *testing.T) {
	svc, events, _ := newService()
	req := browserRequest(Payload{
		Type:     "pageview",
		URL:      "https://www.example.com/pricing?utm_source=news&utm_campaign=launch",
		Referrer: "https://www.google.com/search?q=x",
		Title:    "Pricing",
		Screen:   "1920x1080",
		Props:    map[string]any{"plan": "pro", "n": 3.0, "ok": true, "nested": map[string]any{}},
	})

	if err := svc.Handle(req); err != nil {
		t.Fatal(err)
	}

	row := events.rows[0]

	if row.EventType != TypePageview || row.URLPath != "/pricing" || row.Hostname != "www.example.com" {
		t.Fatalf("bad page fields: %+v", row)
	}

	if row.ReferrerDomain != "google.com" || row.UTMSource != "news" || row.UTMCampaign != "launch" {
		t.Fatalf("bad attribution: %+v", row)
	}

	if row.Browser != "Chrome" || row.DeviceType != "desktop" || len(row.VisitorID) != 32 || len(row.VisitID) != 32 {
		t.Fatalf("bad enrichment: %+v", row)
	}

	if len(row.EventProps) != 3 || row.EventProps["n"] != "3" || row.EventProps["ok"] != "true" {
		t.Fatalf("bad props: %v", row.EventProps)
	}
}

func TestRejectionsAndFilters(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(*Request)
		want   error
	}{
		{"unknown site", func(r *Request) { r.Payload.Website = "nope" }, ErrUnknownWebsite},
		{"foreign host", func(r *Request) { r.Payload.URL = "https://evil.com/" }, ErrForbidden},
		{"missing url", func(r *Request) { r.Payload.URL = "" }, ErrForbidden},
		{"bad scheme", func(r *Request) { r.Payload.URL = "javascript:alert(1)" }, ErrInvalidPayload},
		{"bot", func(r *Request) { r.UserAgent = "Googlebot/2.1" }, ErrIgnored},
		{"dnt", func(r *Request) { r.DoNotTrack = true }, ErrIgnored},
		{"excluded path", func(r *Request) { r.Payload.URL = "https://example.com/admin/x" }, ErrIgnored},
		{"unknown type", func(r *Request) { r.Payload.Type = "weird" }, ErrInvalidPayload},
		{"unnamed event", func(r *Request) { r.Payload.Type = "event" }, ErrInvalidPayload},
		{"outbound disabled", func(r *Request) { r.Payload.Type = "outbound" }, ErrIgnored},
		{"bad api key", func(r *Request) { r.APIKey = "bcn_wrong" }, ErrUnauthorized},
		{"bad api key, unknown site", func(r *Request) { r.APIKey = "bcn_wrong"; r.Payload.Website = "nope" }, ErrUnauthorized},
		{"foreign origin", func(r *Request) { r.Origin = "https://evil.com" }, ErrForbidden},
		{"opaque origin", func(r *Request) { r.Origin = "null" }, ErrForbidden},
		{"uncleaned excluded path", func(r *Request) { r.Payload.URL = "https://example.com//admin/x" }, ErrIgnored},
		{"dot-segment excluded path", func(r *Request) { r.Payload.URL = "https://example.com/x/../admin/x" }, ErrIgnored},
		{"anonymous identify", func(r *Request) { r.Payload.Type = "identify" }, ErrInvalidPayload},
		{"proxied bot", func(r *Request) { proxy(r); r.UserAgent = "Googlebot/2.1" }, ErrIgnored},
		{"proxied dnt", func(r *Request) { proxy(r); r.DoNotTrack = true }, ErrIgnored},
		{"proxied foreign host", func(r *Request) { proxy(r); r.Payload.URL = "https://evil.com/" }, ErrForbidden},
		{"proxied foreign origin", func(r *Request) { proxy(r); r.Origin = "https://evil.com" }, ErrForbidden},
		{"proxied missing url", func(r *Request) { proxy(r); r.Payload.URL = "" }, ErrForbidden},
		{"proxied bad api key", func(r *Request) { proxy(r); r.APIKey = "bcn_wrong" }, ErrUnauthorized},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			svc, events, _ := newService()
			req := browserRequest(Payload{Type: "pageview", URL: "https://example.com/"})
			tc.mutate(&req)

			if err := svc.Handle(req); !errors.Is(err, tc.want) {
				t.Fatalf("got %v, want %v", err, tc.want)
			}

			if len(events.rows) != 0 {
				t.Fatal("rejected request must not enqueue")
			}
		})
	}
}

// proxy turns a browser request into one forwarded by a first-party proxy from the same visitor.
func proxy(r *Request) {
	r.APIKey = apiKey
	r.Proxied = true
	r.ProxiedIP = r.ClientIP
	r.ClientIP = netip.MustParseAddr("192.0.2.50")
}

func TestProxiedBrowserEvent(t *testing.T) {
	svc, events, _ := newService()
	direct := browserRequest(Payload{Type: "pageview", URL: "https://example.com/pricing"})
	// Not in the payload, so the language must come from the forwarded header.
	direct.AcceptLanguage = "de-DE,de;q=0.9"
	proxied := direct
	proxy(&proxied)
	// Forged in the body: a proxied request is a browser request, so these must not count.
	proxied.Payload.IP = "203.0.113.66"
	proxied.Payload.UserAgent = "Googlebot/2.1"

	for _, req := range []Request{direct, proxied} {
		if err := svc.Handle(req); err != nil {
			t.Fatal(err)
		}
	}

	got, want := events.rows[1], events.rows[0]

	if got.VisitorID != want.VisitorID || got.Browser != "Chrome" || got.Language != "de-DE" || got.URLPath != "/pricing" {
		t.Fatalf("a proxied pageview must match the direct one: got %+v, want %+v", got, want)
	}
}

func TestProxiedWithoutKeyIsABrowserRequest(t *testing.T) {
	svc, events, _ := newService()
	req := browserRequest(Payload{Type: "pageview", URL: "https://example.com/"})
	req.Proxied = true
	req.ProxiedIP = netip.MustParseAddr("203.0.113.66")

	if err := svc.Handle(req); err != nil {
		t.Fatal(err)
	}

	if want := svc.Hasher.VisitorID(privacy.Mode("monthly"), siteID, "198.51.100.4", chromeUA, req.Now); events.rows[0].VisitorID != want {
		t.Fatal("without an API key the forwarded IP must be ignored")
	}
}

func TestServerSideEventWithAPIKey(t *testing.T) {
	svc, events, _ := newService()
	req := browserRequest(Payload{Type: "event", Name: "purchase", IP: "203.0.113.9", UserAgent: chromeUA})
	req.APIKey = apiKey
	req.UserAgent = "node"

	if err := svc.Handle(req); err != nil {
		t.Fatal(err)
	}

	row := events.rows[0]

	if row.EventName != "purchase" || row.Browser != "Chrome" || row.Hostname != "" {
		t.Fatalf("unexpected row: %+v", row)
	}

	// The visitor is identified by the forwarded IP and user agent, not the caller's.
	want := svc.Hasher.VisitorID(privacy.Mode("monthly"), siteID, "203.0.113.9", chromeUA, req.Now)

	if row.VisitorID != want {
		t.Fatalf("visitor id from the wrong IP or user agent: %+v", row)
	}
}

func TestServerSideEventIgnoresTransportDetails(t *testing.T) {
	svc, events, _ := newService()
	req := browserRequest(Payload{Type: "event", Name: "invoice_paid"})
	req.APIKey = apiKey
	req.UserAgent = "node"
	req.AcceptLanguage = "*"

	if err := svc.Handle(req); err != nil {
		t.Fatal(err)
	}

	// The caller's server is not the visitor: no browser, language or IP-derived identity from it.
	row := events.rows[0]
	want := svc.Hasher.VisitorID(privacy.Mode("monthly"), siteID, "", "", req.Now)

	if row.Browser != "" || row.Language != "" || row.VisitorID != want {
		t.Fatalf("transport details leaked into the row: %+v", row)
	}
}

func TestServerSideVisitorsAndPaths(t *testing.T) {
	svc, events, _ := newService()
	send := func(p Payload) clickhouse.EventRow {
		req := browserRequest(p)
		req.APIKey = apiKey

		if err := svc.Handle(req); err != nil {
			t.Fatal(err)
		}

		return events.rows[len(events.rows)-1]
	}

	alice := send(Payload{Type: "event", Name: "paid", ID: "alice"})
	bob := send(Payload{Type: "event", Name: "paid", ID: "bob"})

	if alice.VisitorID == bob.VisitorID {
		t.Fatal("server events without IP or user agent must not merge distinct users")
	}

	padded := send(Payload{Type: "event", Name: "paid", IP: " 203.0.113.9 ", UserAgent: chromeUA})

	if padded.VisitorID != svc.Hasher.VisitorID(privacy.Mode("monthly"), siteID, "203.0.113.9", chromeUA, padded.CreatedAt) {
		t.Fatal("a padded forwarded IP must still be used")
	}

	for url, want := range map[string]string{
		"https://example.com": "/", "https://example.com/blog/": "/blog/", "https://example.com/a/./b//c": "/a/b/c",
	} {
		if got := send(Payload{Type: "pageview", URL: url}).URLPath; got != want {
			t.Errorf("%s: path %q, want %q", url, got, want)
		}
	}
}

func TestNormalizers(t *testing.T) {
	for n, want := range map[float64]string{3: "3", 0.25: "0.25", 1234567: "1234567", 1e300: "1e+300", 1e-9: "1e-09"} {
		if got := formatNumber(n); got != want {
			t.Errorf("formatNumber(%v) = %q, want %q", n, got, want)
		}
	}

	if ref := parseReferrer("https://example.com/x", "www.example.com"); ref.domain != "" {
		t.Errorf("www and bare host are the same site, got %+v", ref)
	}

	if got := firstLanguage("  ", "fr-FR,fr;q=0.9"); got != "fr-FR" {
		t.Errorf("blank payload language must fall back to the header, got %q", got)
	}

	if _, ok := rateVital("LCP", 1e300); ok {
		t.Error("absurd vital values must be dropped")
	}
}

func TestVitals(t *testing.T) {
	svc, _, vitals := newService()
	req := browserRequest(Payload{
		Type: "vitals",
		URL:  "https://example.com/",
		Props: map[string]any{
			"LCP": 1800.0, "CLS": 0.3, "INP": 300.0, "TTFB": "fast", "FOO": 1.0,
		},
	})

	if err := svc.Handle(req); err != nil {
		t.Fatal(err)
	}

	ratings := map[string]string{}

	for _, r := range vitals.rows {
		ratings[r.MetricName] = r.Rating
	}

	want := map[string]string{"LCP": "good", "CLS": "poor", "INP": "needs-improvement"}

	if len(ratings) != len(want) {
		t.Fatalf("got %v, want %v", ratings, want)
	}

	for k, v := range want {
		if ratings[k] != v {
			t.Fatalf("got %v, want %v", ratings, want)
		}
	}
}

func TestVitalsPageLoadID(t *testing.T) {
	svc, _, vitals := newService()
	send := func(load string) []string {
		vitals.rows = nil
		req := browserRequest(Payload{
			Type: "vitals", URL: "https://example.com/", Load: load,
			Props: map[string]any{"CLS": 0.1, "INP": 120.0},
		})

		if err := svc.Handle(req); err != nil {
			t.Fatal(err)
		}

		ids := []string{}
		for _, r := range vitals.rows {
			ids = append(ids, r.PageLoadID)
		}

		return ids
	}

	if ids := send("a1b2c3d4e5f60718"); ids[0] != "a1b2c3d4e5f60718" || ids[1] != ids[0] {
		t.Fatalf("client id not kept: %v", ids)
	}

	// Old clients send none; a bad id is not stored. Each report then gets its own id.
	missing, bad := send(""), send("x'); DROP")

	if missing[0] == "" || missing[1] != missing[0] || bad[0] == "x'); DROP" || bad[0] == missing[0] {
		t.Fatalf("missing or invalid id not replaced: %v %v", missing, bad)
	}
}

func BenchmarkHandle(b *testing.B) {
	svc, _, _ := newService()
	svc.Events = discard{}
	req := browserRequest(Payload{Type: "pageview", URL: "https://example.com/blog/post?utm_source=x", Referrer: "https://news.ycombinator.com/"})

	b.ReportAllocs()

	for b.Loop() {
		if err := svc.Handle(req); err != nil {
			b.Fatal(err)
		}
	}
}

type discard struct{}

func (discard) Enqueue(clickhouse.EventRow) bool { return true }
