// Package enrich derives device and geography fields from the user agent and client IP.
package enrich

import (
	"strings"

	"github.com/mileusna/useragent"
)

type Device struct {
	Browser        string
	BrowserVersion string
	OS             string
	OSVersion      string
	DeviceType     string
	Bot            bool
}

// Substrings that mark crawlers, headless browsers and HTTP libraries missed by the parser.
var botMarkers = []string{
	"bot", "crawl", "spider", "slurp", "headless", "lighthouse", "pagespeed", "phantomjs",
	"puppeteer", "playwright", "selenium", "curl/", "wget/", "python-", "python/", "go-http-client",
	"java/", "okhttp", "axios", "node-fetch", "undici", "scrapy", "facebookexternalhit", "uptime",
}

func ParseUA(raw string) Device {
	ua := useragent.Parse(raw)
	// Cubot is an Android phone brand, not a crawler, despite the "bot" marker.
	lower := strings.ReplaceAll(strings.ToLower(raw), "cubot", "")
	bot := raw == "" || ua.Bot

	for _, marker := range botMarkers {
		if bot {
			break
		}

		bot = strings.Contains(lower, marker)
	}

	deviceType := "other"

	switch {
	case ua.Tablet:
		deviceType = "tablet"
	case ua.Mobile:
		deviceType = "mobile"
	case ua.Desktop:
		deviceType = "desktop"
	}

	major, _, _ := strings.Cut(ua.Version, ".")

	return Device{
		Browser:        ua.Name,
		BrowserVersion: major,
		OS:             ua.OS,
		OSVersion:      ua.OSVersion,
		DeviceType:     deviceType,
		Bot:            bot,
	}
}
