package ingest

import (
	"strings"
	"testing"

	"beacon/ingest/internal/clickhouse"
)

func TestVitalCauses(t *testing.T) {
	svc, _, vitals := newService()
	send := func(causes map[string]VitalCause) map[string]clickhouse.VitalRow {
		vitals.rows = nil
		req := browserRequest(Payload{
			Type: "vitals", URL: "https://example.com/", Causes: causes,
			Props: map[string]any{"LCP": 3000.0, "CLS": 0.3, "INP": 300.0, "TTFB": 90.0},
		})

		if err := svc.Handle(req); err != nil {
			t.Fatal(err)
		}

		rows := map[string]clickhouse.VitalRow{}
		for _, r := range vitals.rows {
			rows[r.MetricName] = r
		}

		return rows
	}

	// Each metric keeps only the fields it can have.
	full := VitalCause{Target: " img.hero ", URL: "https://u:p@cdn.example.com/a%20b.webp?sig=x#y", Type: "keyboard"}
	rows := send(map[string]VitalCause{"LCP": full, "CLS": full, "INP": full, "TTFB": full, "FOO": full})

	for metric, want := range map[string]clickhouse.VitalRow{
		"LCP":  {Target: "img.hero", TargetURL: "https://cdn.example.com/a%20b.webp"},
		"CLS":  {Target: "img.hero"},
		"INP":  {Target: "img.hero", InteractionType: "keyboard"},
		"TTFB": {},
	} {
		got := rows[metric]

		if got.Target != want.Target || got.TargetURL != want.TargetURL || got.InteractionType != want.InteractionType {
			t.Errorf("%s: got %q %q %q, want %q %q %q", metric,
				got.Target, got.TargetURL, got.InteractionType, want.Target, want.TargetURL, want.InteractionType)
		}
	}

	// Forged or oversized fields are dropped or clipped; the measurement itself is kept.
	rows = send(map[string]VitalCause{
		"LCP": {Target: strings.Repeat("é", 300), URL: "data:image/png;base64,AAAA"},
		"INP": {Target: "a\nb\x00c", Type: "<script>"},
	})

	if got := rows["LCP"]; len([]rune(got.Target)) != maxVitalTarget || got.TargetURL != "" {
		t.Errorf("LCP not clipped: %d runes, url %q", len([]rune(got.Target)), got.TargetURL)
	}

	if got := rows["INP"]; got.Target != "a b c" || got.InteractionType != "" {
		t.Errorf("INP not cleaned: %q %q", got.Target, got.InteractionType)
	}

	// Older trackers send no causes.
	if got := send(nil); len(got) != 4 || got["LCP"].Target != "" {
		t.Errorf("a report without causes must still be stored: %+v", got)
	}
}
