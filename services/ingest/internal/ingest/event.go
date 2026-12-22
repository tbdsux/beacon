// Package ingest validates, filters and enriches tracker payloads into ClickHouse rows.
package ingest

import (
	"cmp"
	"errors"
	"math"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// Event types; keep in sync with packages/shared EventType.
const (
	TypePageview uint8 = 1
	TypeCustom   uint8 = 2
	TypeIdentify uint8 = 3
	TypeOutbound uint8 = 4
	TypeDownload uint8 = 5
	// TypeEngagement rows add time and scroll depth to a pageview. They are not something a visitor did,
	// so queries that count visits, visitors or events leave them out.
	TypeEngagement uint8 = 6
	TypeNotFound   uint8 = 7
	TypeFormSubmit uint8 = 8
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
	// Vitals and errors only: the page load they belong to, the same in every report the page sends.
	Load string `json:"load"`
	// Vitals only: what was behind each metric's score, by metric name.
	Causes     map[string]VitalCause `json:"causes"`
	Engagement *Engagement           `json:"engagement"`
	Error      *ErrorReport          `json:"error"`
	// Server-side (API key) requests may forward the end user's IP and user agent.
	IP        string `json:"ip"`
	UserAgent string `json:"user_agent"`
}

// Engagement is what happened on a page since its last report, so the rows of a pageview can be added up.
type Engagement struct {
	// Milliseconds the page was visible and in use.
	Time float64 `json:"time"`
	// Percentage points of the page's height newly scrolled into view.
	Scroll float64 `json:"scroll"`
	// First marks a pageview's first report.
	First bool `json:"first"`
	// Milliseconds since the pageview.
	Age float64 `json:"age"`
}

// ErrorReport is an uncaught JavaScript error or an unhandled promise rejection, which has no source.
type ErrorReport struct {
	Message string `json:"message"`
	Source  string `json:"source"`
	Line    uint32 `json:"line"`
	Column  uint32 `json:"column"`
	Stack   string `json:"stack"`
}

var (
	screenRe   = regexp.MustCompile(`^\d{1,5}x\d{1,5}$`)
	loadRe     = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)
	eventTypes = map[string]uint8{
		"pageview":   TypePageview,
		"event":      TypeCustom,
		"identify":   TypeIdentify,
		"outbound":   TypeOutbound,
		"download":   TypeDownload,
		"engagement": TypeEngagement,
		"notFound":   TypeNotFound,
		"form":       TypeFormSubmit,
	}
	// The query and fragment of a URL inside an error message or stack, up to its `:line:column`. Keep in
	// sync with URL_TAIL_RE in the SDK: other clients may not have stripped them.
	urlTailRe = regexp.MustCompile(`(/[^\s?#"<>]*)[?#][^\s"<>]*?((?::\d{1,7}){0,2}[)']?(?:[\s"<>]|$))`)
	// The first stack frame that names a file: `at fn (https://…/app.js:10:5)` or `fn@https://…/app.js:10:5`.
	frameRe = regexp.MustCompile(`(https?://[^\s()]+?):(\d{1,9}):(\d{1,9})(?:\D|$)`)
)

const (
	maxProps      = 20
	maxPropKey    = 50
	maxPropValue  = 500
	maxText       = 500
	maxEventName  = 100
	maxShortField = 50
	maxStack      = 2000
	// A tab can stay open for days. Reports this long after the pageview are dropped, so a client cannot
	// write further into the past.
	maxPageAge = 24 * time.Hour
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

// pageAge returns how long before the report its page was opened.
func (e *Engagement) pageAge() (time.Duration, error) {
	switch {
	case e == nil:
		return 0, ErrInvalidPayload
	case e.Age > float64(maxPageAge.Milliseconds()):
		return 0, ErrIgnored
	default:
		return time.Duration(max(e.Age, 0)) * time.Millisecond, nil
	}
}

// clean strips the query and fragment from every URL in an error's text; they can hold tokens and emails.
func clean(s string) string {
	return urlTailRe.ReplaceAllString(clip(s, maxStack), "$1$2")
}

// normalize cleans an error's text and finds where a promise rejection came from.
func (e ErrorReport) normalize() ErrorReport {
	// Chrome alone adds the prefix, and not to promise rejections.
	message := strings.TrimSpace(strings.TrimPrefix(clean(e.Message), "Uncaught "))
	out := ErrorReport{
		Message: cmp.Or(clip(message, maxText), "(no message)"),
		Source:  clip(clean(e.Source), maxText),
		Line:    e.Line,
		Column:  e.Column,
		Stack:   clean(e.Stack),
	}

	if frame := frameRe.FindStringSubmatch(out.Stack); out.Source == "" && frame != nil {
		out.Source = clip(frame[1], maxText)
		// At most 9 digits, which always fit.
		line, _ := strconv.ParseUint(frame[2], 10, 32)
		column, _ := strconv.ParseUint(frame[3], 10, 32)
		out.Line, out.Column = uint32(line), uint32(column)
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
