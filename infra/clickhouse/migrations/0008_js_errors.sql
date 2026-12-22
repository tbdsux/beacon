-- JavaScript errors, apart from events so they never affect event counts. No visitor_id or visit_id:
-- page_load_id repeats across a page load's reports, so with one of those it would link ids that the
-- salt rotation keeps apart (as in web_vitals).
CREATE TABLE IF NOT EXISTS analytics.js_errors (
    website_id UUID,
    created_at DateTime64(3, 'UTC'),
    page_load_id String,
    url_path String,
    message String,
    source String,                      -- script URL, without query string or fragment
    line UInt32,
    column UInt32,
    stack String,
    browser LowCardinality(String),
    browser_version LowCardinality(String),
    os LowCardinality(String),
    device_type LowCardinality(String),
    country FixedString(2)
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(created_at)
ORDER BY (website_id, toStartOfHour(created_at), message)
SETTINGS index_granularity = 8192;
