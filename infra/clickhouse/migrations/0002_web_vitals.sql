CREATE TABLE IF NOT EXISTS analytics.web_vitals (
    website_id UUID,
    visit_id FixedString(32),
    created_at DateTime64(3, 'UTC'),
    url_path String,
    metric_name LowCardinality(String), -- LCP | INP | CLS | TTFB
    metric_value Float64,
    rating LowCardinality(String),      -- good | needs-improvement | poor
    device_type LowCardinality(String),
    browser LowCardinality(String),
    country FixedString(2)
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(created_at)
ORDER BY (website_id, metric_name, toStartOfHour(created_at), url_path)
SETTINGS index_granularity = 8192;
