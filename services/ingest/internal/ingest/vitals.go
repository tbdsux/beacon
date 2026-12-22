package ingest

import (
	"net/url"
	"strings"
	"unicode"
)

const maxVitalTarget = 200

// VitalCause is what the tracker found behind one metric's score. Trackers before it sent none.
type VitalCause struct {
	// Target is a data-beacon-label or a short selector, never the element's text.
	Target string `json:"target"`
	// URL is the image behind an LCP.
	URL string `json:"url"`
	// Type is how the visitor interacted: "pointer" or "keyboard" (INP).
	Type string `json:"type"`
}

// clean drops what the metric cannot have, so a forged report stores nothing unexpected.
func (c VitalCause) clean(metric string) VitalCause {
	var out VitalCause

	// The server's own response time has no element.
	if metric == "TTFB" {
		return out
	}

	// Targets end up in one-line alerts and tables.
	out.Target = clip(strings.TrimSpace(strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return ' '
		}

		return r
	}, c.Target)), maxVitalTarget)

	if metric == "LCP" {
		out.URL = imageURL(c.URL)
	}

	if metric == "INP" && (c.Type == "pointer" || c.Type == "keyboard") {
		out.Type = c.Type
	}

	return out
}

// imageURL keeps only scheme, host and path: a query can hold a signature or a visitor's data.
func imageURL(raw string) string {
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") {
		return ""
	}

	return clip((&url.URL{Scheme: u.Scheme, Host: u.Host, Path: u.Path, RawPath: u.RawPath}).String(), maxText)
}
