// Package ingest validates, filters and enriches tracker payloads into ClickHouse rows.
package ingest

import (
	"errors"
	"math"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Event types; keep in sync with packages/shared EventType.
const (
	TypePageview uint8 = 1
	TypeCustom   uint8 = 2
	TypeIdentify uint8 = 3
	TypeOutbound uint8 = 4
	TypeDownload uint8 = 5
)

var (
	ErrInvalidPayload = errors.New("invalid payload")
	ErrUnknownWebsite = errors.New("unknown website")
	ErrUnauthorized   = errors.New("invalid api key")
	ErrForbidden      = errors.New("forbidden")
	// ErrIgnored covers bots, DNT, exclusions and disabled features; clients still get 202.
	ErrIgnored    = errors.New("ignored")
	ErrOverloaded = errors.New("overloaded")
)

// Payload is the JSON body sent by the tracker or by server-side API clients.
type Payload struct {
	Website  string         `json:"website"`
	Type     string         `json:"type"`
	Name     string         `json:"name"`
	URL      string         `json:"url"`
	Referrer string         `json:"referrer"`
	Title    string         `json:"title"`
	Screen   string         `json:"screen"`
	Language string         `json:"language"`
	ID       string         `json:"id"`
	Props    map[string]any `json:"props"`
	// Vitals only: the page load they belong to, the same in every report the page sends.
	Load string `json:"load"`
	// Vitals only: what was behind each metric's score, by metric name.
	Causes map[string]VitalCause `json:"causes"`
	// Server-side (API key) requests may forward the end user's IP and user agent.
	IP        string `json:"ip"`
	UserAgent string `json:"user_agent"`
}

var (
	screenRe   = regexp.MustCompile(`^\d{1,5}x\d{1,5}$`)
	loadRe     = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)
	eventTypes = map[string]uint8{
		"pageview": TypePageview,
		"event":    TypeCustom,
		"identify": TypeIdentify,
		"outbound": TypeOutbound,
		"download": TypeDownload,
	}
)

const (
	maxProps      = 20
	maxPropKey    = 50
	maxPropValue  = 500
	maxText       = 500
	maxEventName  = 100
	maxShortField = 50
)

// clip truncates to n runes, dropping invalid UTF-8.
func clip(s string, n int) string {
	if !utf8.ValidString(s) {
		s = strings.ToValidUTF8(s, "")
	}

	if utf8.RuneCountInString(s) <= n {
		return s
	}

	return string([]rune(s)[:n])
}

// normalizeProps stringifies scalar values; nested values are dropped. Keys are kept in sorted order.
func normalizeProps(in map[string]any) map[string]string {
	keys := make([]string, 0, len(in))

	for k := range in {
		keys = append(keys, k)
	}

	slices.Sort(keys)

	out := make(map[string]string, min(len(keys), maxProps))

	for _, k := range keys {
		if len(out) == maxProps {
			break
		}

		var v string

		switch val := in[k].(type) {
		case string:
			v = val
		case bool:
			v = strconv.FormatBool(val)
		case float64:
			v = formatNumber(val)
		default:
			continue
		}

		if key := clip(strings.TrimSpace(k), maxPropKey); key != "" {
			out[key] = clip(v, maxPropValue)
		}
	}

	return out
}

type referrer struct {
	domain string
	path   string
}

// formatNumber prints like JavaScript's String(n): plain digits, exponent form only for huge or tiny values.
func formatNumber(n float64) string {
	if a := math.Abs(n); a >= 1e21 || (a != 0 && a < 1e-6) {
		return strconv.FormatFloat(n, 'g', -1, 64)
	}

	return strconv.FormatFloat(n, 'f', -1, 64)
}

// parseReferrer strips a leading "www." and drops same-host (internal) referrers.
func parseReferrer(raw, pageHost string) referrer {
	u, err := url.Parse(raw)
	if raw == "" || err != nil || u.Host == "" {
		return referrer{}
	}

	host := strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")

	if host == strings.TrimPrefix(strings.ToLower(pageHost), "www.") {
		return referrer{}
	}

	return referrer{domain: clip(host, maxText), path: clip(u.Path, maxText)}
}

func firstLanguage(payload, header string) string {
	if payload = strings.TrimSpace(payload); payload != "" {
		return clip(payload, 35)
	}

	tag, _, _ := strings.Cut(header, ",")
	tag, _, _ = strings.Cut(tag, ";")

	return clip(strings.TrimSpace(tag), 35)
}

// Web Vitals thresholds (good, poor) per https://web.dev/articles/vitals, plus a sanity cap
// (an hour in ms; CLS 100) above which a value is junk that would skew aggregates.
var vitalThresholds = map[string][3]float64{
	"LCP":  {2500, 4000, 3_600_000},
	"INP":  {200, 500, 3_600_000},
	"CLS":  {0.1, 0.25, 100},
	"TTFB": {800, 1800, 3_600_000},
}

func rateVital(name string, value float64) (string, bool) {
	t, ok := vitalThresholds[name]
	if !ok || math.IsNaN(value) || value < 0 || value > t[2] {
		return "", false
	}

	switch {
	case value <= t[0]:
		return "good", true
	case value <= t[1]:
		return "needs-improvement", true
	default:
		return "poor", true
	}
}
