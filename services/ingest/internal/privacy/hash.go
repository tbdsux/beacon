// Package privacy derives cookieless visitor and visit identifiers from rotating HMAC salts.
// Raw IPs and user agents are only ever hashed, never returned or stored.
package privacy

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"time"
)

type Mode string

const (
	Monthly Mode = "monthly"
	Daily   Mode = "daily"
)

type Hasher struct {
	secret []byte
}

func NewHasher(secret []byte) *Hasher {
	return &Hasher{secret: secret}
}

// VisitorID rotates on the first of each UTC month (monthly) or at UTC midnight (daily).
func (h *Hasher) VisitorID(mode Mode, websiteID, ip, userAgent string, now time.Time) string {
	period := now.UTC().Format("2006-01")

	if mode == Daily {
		period = now.UTC().Format("2006-01-02")
	}

	return sum(h.salt("visitor", period), websiteID, ip, userAgent)
}

// VisitID groups a visitor's events into hourly UTC buckets. The dashboard's queries rely on that to find
// all events of a visit (`visits` in packages/db-clickhouse/src/analytics.ts).
func (h *Hasher) VisitID(visitorID string, now time.Time) string {
	now = now.UTC()

	return sum(h.salt("visit", now.Format("2006-01-02")), visitorID, now.Format("2006-01-02T15"))
}

// salt derives each period's key from the secret, so every ingest replica agrees without shared state.
// Tradeoff: whoever holds INGEST_SECRET and stored ids can recompute past salts and brute-force IPv4 + common
// user agents to link or de-anonymize old visitor ids. Rotating the secret limits that; random per-period
// salts would remove it but need shared storage, and any change here re-keys every visitor id mid-period.
func (h *Hasher) salt(purpose, period string) []byte {
	mac := hmac.New(sha256.New, h.secret)
	mac.Write([]byte(purpose + "|" + period))

	return mac.Sum(nil)
}

// sum joins parts with "|" unprefixed. Website ids, IPs, visitor ids and timestamps never contain "|";
// the user agent is last, and the "id:" stand-in for an IP only comes with an empty user agent, so the
// join is unambiguous. Length-prefixing would change every existing id.
func sum(key []byte, parts ...string) string {
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte(strings.Join(parts, "|")))

	return hex.EncodeToString(mac.Sum(nil))[:32]
}
