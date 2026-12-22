// Package clickhouse buffers analytics rows in bounded channels and batch-inserts them.
package clickhouse

import (
	"context"
	"fmt"
	"time"

	"github.com/ClickHouse/clickhouse-go/v2"
	"github.com/ClickHouse/clickhouse-go/v2/lib/driver"
)

type EventRow struct {
	WebsiteID      string            `ch:"website_id"`
	VisitorID      string            `ch:"visitor_id"`
	VisitID        string            `ch:"visit_id"`
	DistinctID     string            `ch:"distinct_id"`
	CreatedAt      time.Time         `ch:"created_at"`
	EventType      uint8             `ch:"event_type"`
	EventName      string            `ch:"event_name"`
	EventProps     map[string]string `ch:"event_props"`
	Hostname       string            `ch:"hostname"`
	URLPath        string            `ch:"url_path"`
	URLQuery       string            `ch:"url_query"`
	PageTitle      string            `ch:"page_title"`
	ReferrerDomain string            `ch:"referrer_domain"`
	ReferrerPath   string            `ch:"referrer_path"`
	UTMSource      string            `ch:"utm_source"`
	UTMMedium      string            `ch:"utm_medium"`
	UTMCampaign    string            `ch:"utm_campaign"`
	UTMTerm        string            `ch:"utm_term"`
	UTMContent     string            `ch:"utm_content"`
	Browser        string            `ch:"browser"`
	BrowserVersion string            `ch:"browser_version"`
	OS             string            `ch:"os"`
	OSVersion      string            `ch:"os_version"`
	DeviceType     string            `ch:"device_type"`
	Screen         string            `ch:"screen"`
	Language       string            `ch:"language"`
	Country        string            `ch:"country"`
	Region         string            `ch:"region"`
	City           string            `ch:"city"`
	EngagedMs      uint32            `ch:"engaged_ms"`
	ScrollDepth    uint8             `ch:"scroll_depth"`
	EngagedViews   uint8             `ch:"engaged_views"`
}

// VitalRow has no visit_id: its page_load_id repeats across reports, so a visit_id would let it link
// visit ids that the salt rotation keeps apart (a tab open over midnight, a phone changing networks).
type VitalRow struct {
	WebsiteID       string    `ch:"website_id"`
	CreatedAt       time.Time `ch:"created_at"`
	URLPath         string    `ch:"url_path"`
	MetricName      string    `ch:"metric_name"`
	MetricValue     float64   `ch:"metric_value"`
	Rating          string    `ch:"rating"`
	DeviceType      string    `ch:"device_type"`
	Browser         string    `ch:"browser"`
	Country         string    `ch:"country"`
	PageLoadID      string    `ch:"page_load_id"`
	Target          string    `ch:"target"`
	TargetURL       string    `ch:"target_url"`
	InteractionType string    `ch:"interaction_type"`
}

// ErrorRow has no visitor or visit id, for the same reason: errors repeat for as long as a page stays open.
type ErrorRow struct {
	WebsiteID      string    `ch:"website_id"`
	CreatedAt      time.Time `ch:"created_at"`
	PageLoadID     string    `ch:"page_load_id"`
	URLPath        string    `ch:"url_path"`
	Message        string    `ch:"message"`
	Source         string    `ch:"source"`
	Line           uint32    `ch:"line"`
	Column         uint32    `ch:"column"`
	Stack          string    `ch:"stack"`
	Browser        string    `ch:"browser"`
	BrowserVersion string    `ch:"browser_version"`
	OS             string    `ch:"os"`
	DeviceType     string    `ch:"device_type"`
	Country        string    `ch:"country"`
}

const (
	InsertEvents = `INSERT INTO analytics.events (website_id, visitor_id, visit_id, distinct_id, created_at,
		event_type, event_name, event_props, hostname, url_path, url_query, page_title, referrer_domain,
		referrer_path, utm_source, utm_medium, utm_campaign, utm_term, utm_content, browser, browser_version,
		os, os_version, device_type, screen, language, country, region, city, engaged_ms, scroll_depth,
		engaged_views)`
	InsertVitals = `INSERT INTO analytics.web_vitals (website_id, created_at, url_path, metric_name,
		metric_value, rating, device_type, browser, country, page_load_id, target, target_url, interaction_type)`
	InsertErrors = `INSERT INTO analytics.js_errors (website_id, created_at, page_load_id, url_path, message,
		source, line, column, stack, browser, browser_version, os, device_type, country)`
)

type Options struct {
	Addr     string
	User     string
	Password string
}

func Open(opts Options) (driver.Conn, error) {
	conn, err := clickhouse.Open(&clickhouse.Options{
		Addr:        []string{opts.Addr},
		Auth:        clickhouse.Auth{Database: "analytics", Username: opts.User, Password: opts.Password},
		Compression: &clickhouse.Compression{Method: clickhouse.CompressionLZ4},
		DialTimeout: 5 * time.Second,
	})
	if err != nil {
		return nil, fmt.Errorf("open clickhouse: %w", err)
	}

	return conn, nil
}

// BatchSender inserts rows with one native batch per call.
func BatchSender[T any](conn driver.Conn, query string) func(context.Context, []T) error {
	return func(ctx context.Context, rows []T) error {
		batch, err := conn.PrepareBatch(ctx, query)
		if err != nil {
			return fmt.Errorf("prepare batch: %w", err)
		}

		for i := range rows {
			if err := batch.AppendStruct(&rows[i]); err != nil {
				_ = batch.Abort()

				return fmt.Errorf("append row: %w", err)
			}
		}

		if err := batch.Send(); err != nil {
			return fmt.Errorf("send batch: %w", err)
		}

		return nil
	}
}
