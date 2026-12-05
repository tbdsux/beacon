package privacy

import (
	"testing"
	"time"
)

func TestVisitorRotation(t *testing.T) {
	h := NewHasher([]byte("test-secret-0123456789"))
	day1 := time.Date(2026, 12, 5, 10, 0, 0, 0, time.UTC)
	day2 := day1.Add(24 * time.Hour)
	nextMonth := time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC)

	monthly := h.VisitorID(Monthly, "site", "1.2.3.4", "ua", day1)

	if len(monthly) != 32 {
		t.Fatalf("want 32 hex chars, got %d", len(monthly))
	}

	if monthly != h.VisitorID(Monthly, "site", "1.2.3.4", "ua", day2) {
		t.Fatal("monthly id must be stable within a month")
	}

	if monthly == h.VisitorID(Monthly, "site", "1.2.3.4", "ua", nextMonth) {
		t.Fatal("monthly id must rotate next month")
	}

	if h.VisitorID(Daily, "site", "1.2.3.4", "ua", day1) == h.VisitorID(Daily, "site", "1.2.3.4", "ua", day2) {
		t.Fatal("daily id must rotate next day")
	}

	if monthly == h.VisitorID(Monthly, "other-site", "1.2.3.4", "ua", day1) {
		t.Fatal("ids must differ per website")
	}

	visit := h.VisitID(monthly, day1)

	if visit != h.VisitID(monthly, day1.Add(30*time.Minute)) {
		t.Fatal("visit id must be stable within the hour")
	}

	if visit == h.VisitID(monthly, day1.Add(time.Hour)) {
		t.Fatal("visit id must change next hour")
	}
}
