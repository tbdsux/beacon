package ingest

import (
	"errors"
	"net/netip"
	"strings"
	"testing"
	"time"

	"beacon/ingest/internal/cache"
	"beacon/ingest/internal/clickhouse"
	"beacon/ingest/internal/enrich"
)

func site(s *Service) *cache.Website { return s.Snapshot().Websites[siteID] }

func engagementRequest(e *Engagement) Request {
	return browserRequest(Payload{Type: "engagement", URL: "https://example.com/pricing", Engagement: e})
}

func TestEngagementJoinsItsPageview(t *testing.T) {
	for _, mode := range []string{"monthly", "daily"} {
		svc, events, _ := newService()
		svc.Snapshot().SaltMode = mode

		// Opened at 23:50 on the last day of the month, reported 25 minutes later: hour, day, month and
		// salt have all changed.
		opened := time.Date(2026, 12, 31, 23, 50, 0, 0, time.UTC)
		view := browserRequest(Payload{Type: "pageview", URL: "https://example.com/pricing"})
		view.Now = opened
		report := engagementRequest(&Engagement{Time: 61_000.7, Scroll: 80, First: true, Age: 25 * 60_000})
		report.Now = opened.Add(25 * time.Minute)

		for _, req := range []Request{view, report} {
			if err := svc.Handle(req); err != nil {
				t.Fatal(err)
			}
		}

		pageview, row := events.rows[0], events.rows[1]

		if row.VisitID != pageview.VisitID || row.VisitorID != pageview.VisitorID || !row.CreatedAt.Equal(opened) {
			t.Fatalf("%s: report is not on its pageview's visit: %+v", mode, row)
		}

		if row.EventType != TypeEngagement || row.EngagedMs != 61_000 || row.ScrollDepth != 80 || row.EngagedViews != 1 {
			t.Fatalf("%s: bad engagement: %+v", mode, row)
		}

		if pageview.EngagedMs != 0 || pageview.EngagedViews != 0 {
			t.Fatalf("%s: pageview carries engagement: %+v", mode, pageview)
		}
	}
}

func TestEngagementIsCapped(t *testing.T) {
	cases := map[string]struct {
		in     Engagement
		ms     uint32
		scroll uint8
	}{
		"longer than the page was open": {Engagement{Time: 9e12, Scroll: 1e9, Age: 5000}, 5000, 100},
		"negative":                      {Engagement{Time: -5, Scroll: -5, Age: 5000}, 0, 0},
		"clock moved back":              {Engagement{Time: 4000, Scroll: 10, Age: -60_000}, 0, 10},
	}

	for name, tc := range cases {
		svc, events, _ := newService()
		req := engagementRequest(&tc.in)

		if err := svc.Handle(req); err != nil {
			t.Fatalf("%s: %v", name, err)
		}

		row := events.rows[0]

		if row.EngagedMs != tc.ms || row.ScrollDepth != tc.scroll || row.EngagedViews != 0 || row.CreatedAt.After(req.Now) {
			t.Errorf("%s: %+v", name, row)
		}
	}

	svc, events, _ := newService()

	if err := svc.Handle(engagementRequest(nil)); !errors.Is(err, ErrInvalidPayload) {
		t.Errorf("no measurements: got %v", err)
	}

	if err := svc.Handle(engagementRequest(&Engagement{Time: 1, Age: 25 * 3_600_000})); !errors.Is(err, ErrIgnored) {
		t.Errorf("days-old page: got %v", err)
	}

	if len(events.rows) != 0 {
		t.Errorf("refused reports were stored: %+v", events.rows)
	}
}

func TestNotFoundAndFormsNeedTheirSetting(t *testing.T) {
	svc, events, _ := newService()
	notFound := browserRequest(Payload{Type: "notFound", Name: "not_found", URL: "https://example.com/gone?x=1"})
	form := browserRequest(Payload{
		Type: "form", Name: "form_submit", URL: "https://example.com/contact",
		Props: map[string]any{"form": "contact", "email": "jane@example.com"},
	})

	for _, req := range []Request{notFound, form} {
		if err := svc.Handle(req); !errors.Is(err, ErrIgnored) {
			t.Errorf("%s while off: got %v", req.Payload.Type, err)
		}
	}

	site(svc).TrackNotFound = true
	site(svc).TrackForms = true

	for _, req := range []Request{notFound, form} {
		if err := svc.Handle(req); err != nil {
			t.Fatal(err)
		}
	}

	if row := events.rows[0]; row.EventType != TypeNotFound || row.URLPath != "/gone" {
		t.Errorf("bad 404 row: %+v", row)
	}

	row := events.rows[1]

	if row.EventType != TypeFormSubmit || len(row.EventProps) != 1 || row.EventProps["form"] != "contact" {
		t.Errorf("a form row must hold the form's name and nothing else: %+v", row)
	}
}

func TestErrors(t *testing.T) {
	svc, events, _ := newService()
	errs := &sink[clickhouse.ErrorRow]{}
	svc.Errors = errs
	req := browserRequest(Payload{
		Type: "error", URL: "https://example.com/checkout?token=abc", Load: "12345678-90", ID: "user-42",
		Error: &ErrorReport{
			Message: "Uncaught TypeError: failed to load https://api.example.com/me?token=abc#x",
			Source:  "https://example.com/app.js?v=9", Line: 10, Column: 5,
			Stack: "TypeError: x\n    at go (https://example.com/app.js?v=9:10:5)",
		},
	})

	if err := svc.Handle(req); !errors.Is(err, ErrIgnored) {
		t.Fatalf("while off: got %v", err)
	}

	site(svc).TrackErrors = true

	if err := svc.Handle(req); err != nil {
		t.Fatal(err)
	}

	want := clickhouse.ErrorRow{
		WebsiteID: siteID, CreatedAt: req.Now, PageLoadID: "12345678-90", URLPath: "/checkout",
		Message: "TypeError: failed to load https://api.example.com/me", Source: "https://example.com/app.js",
		Line: 10, Column: 5, Stack: "TypeError: x\n    at go (https://example.com/app.js:10:5)",
		Browser: "Chrome", BrowserVersion: errs.rows[0].BrowserVersion, OS: "Windows", DeviceType: "desktop",
	}

	if errs.rows[0] != want || len(events.rows) != 0 {
		t.Fatalf("got %+v\nwant %+v", errs.rows[0], want)
	}

	req.Payload.Error = nil

	if err := svc.Handle(req); !errors.Is(err, ErrInvalidPayload) {
		t.Errorf("no error in the payload: got %v", err)
	}
}

func TestNormalizeError(t *testing.T) {
	cases := map[string]struct{ in, want ErrorReport }{
		"rejection takes its place from the stack": {
			ErrorReport{Message: "Error: no", Stack: "Error: no\n    at https://example.com/a.js:3:14\n    at https://example.com/b.js:1:1"},
			ErrorReport{Message: "Error: no", Source: "https://example.com/a.js", Line: 3, Column: 14, Stack: "Error: no\n    at https://example.com/a.js:3:14\n    at https://example.com/b.js:1:1"},
		},
		"port, Safari frame": {
			ErrorReport{Message: "x", Stack: "go@http://localhost:3000/a.js?t=1:7:9\nglobal code@http://localhost:3000/a.js?t=1:9:1"},
			ErrorReport{Message: "x", Source: "http://localhost:3000/a.js", Line: 7, Column: 9, Stack: "go@http://localhost:3000/a.js:7:9\nglobal code@http://localhost:3000/a.js:9:1"},
		},
		"no message": {ErrorReport{Message: "Uncaught "}, ErrorReport{Message: "(no message)"}},
		"quoted and relative URLs": {
			ErrorReport{Message: `GET "/api/me?email=a@b.c" and '/x?q=o'brien' failed? yes`},
			ErrorReport{Message: `GET "/api/me" and '/x' failed? yes`},
		},
		"clipped": {
			ErrorReport{Message: strings.Repeat("é", 9000)},
			ErrorReport{Message: strings.Repeat("é", maxText)},
		},
	}

	for name, tc := range cases {
		if got := tc.in.normalize(); got != tc.want {
			t.Errorf("%s:\n got %+v\nwant %+v", name, got, tc.want)
		}
	}
}

func TestDatacenterFilter(t *testing.T) {
	datacenters, err := enrich.ParseDatacenters("198.51.100.0-198.51.100.255")
	if err != nil {
		t.Fatal(err)
	}

	cloud, home := netip.MustParseAddr("198.51.100.4"), netip.MustParseAddr("203.0.113.9")
	cases := map[string]struct {
		off    bool
		mutate func(*Request)
		want   error
	}{
		"browser in a datacenter":     {mutate: func(*Request) {}, want: ErrIgnored},
		"browser at home":             {mutate: func(r *Request) { r.ClientIP = home }},
		"setting off":                 {off: true, mutate: func(*Request) {}},
		"visitor behind a proxy":      {mutate: func(r *Request) { proxy(r); r.ProxiedIP = home }},
		"datacenter behind a proxy":   {mutate: func(r *Request) { proxy(r); r.ClientIP, r.ProxiedIP = home, cloud }, want: ErrIgnored},
		"proxy without a visitor IP":  {mutate: func(r *Request) { proxy(r); r.ProxiedIP = netip.Addr{} }},
		"server event with a key":     {mutate: func(r *Request) { r.APIKey = apiKey }},
		"server event, forwarded IP ": {mutate: func(r *Request) { r.APIKey = apiKey; r.Payload.IP = cloud.String() }},
	}

	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			svc, events, _ := newService()
			svc.Datacenters = datacenters
			site(svc).ExcludeDatacenters = !tc.off
			req := browserRequest(Payload{Type: "pageview", URL: "https://example.com/"})
			tc.mutate(&req)

			if err := svc.Handle(req); !errors.Is(err, tc.want) {
				t.Fatalf("got %v, want %v", err, tc.want)
			}

			if stored := len(events.rows) == 1; stored != (tc.want == nil) {
				t.Errorf("%d rows stored", len(events.rows))
			}
		})
	}
}
