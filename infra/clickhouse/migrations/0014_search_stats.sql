-- Google Search Console statistics per day. A day read again gets rows with a newer synced_at, which
-- replace the old ones; queries read with FINAL so the two are never added up.
CREATE TABLE IF NOT EXISTS analytics.search_stats (
    website_id UUID,
    link_id UUID,                  -- app.search_console_links.id
    date Date,                     -- Google's day, in Pacific time
    report LowCardinality(String), -- total | query | page | pair (query and page)
    query String,
    page String,
    clicks UInt64,
    impressions UInt64,
    position Float64,              -- Average over the row's impressions
    synced_at DateTime64(3, 'UTC')
)
ENGINE = ReplacingMergeTree(synced_at)
PARTITION BY toYYYYMM(date)
ORDER BY (website_id, link_id, report, date, query, page);
