package ingest

import (
	"errors"
	"testing"
	"time"

	"beacon/ingest/internal/cache"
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
