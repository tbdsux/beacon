CREATE TABLE IF NOT EXISTS analytics.events (
    event_id UUID DEFAULT generateUUIDv4(),
    website_id UUID,
    visitor_id FixedString(32),         -- Rotating cookieless HMAC (monthly default / daily strict)
    visit_id FixedString(32),           -- Visit HMAC (time-bucketed)
    distinct_id String DEFAULT '',      -- Opt-in ID via window.beacon.identify()
    created_at DateTime64(3, 'UTC'),

    -- 1 = pageview, 2 = custom_event, 3 = identify, 4 = outbound_click, 5 = file_download
    event_type UInt8,
    event_name LowCardinality(String),
    event_props Map(String, String),

    hostname LowCardinality(String),
    url_path String,
    url_query String,
    page_title String,
    referrer_domain LowCardinality(String),
    referrer_path String,

    utm_source LowCardinality(String),
    utm_medium LowCardinality(String),
    utm_campaign LowCardinality(String),
    utm_term LowCardinality(String),
    utm_content LowCardinality(String),

    browser LowCardinality(String),
    browser_version LowCardinality(String),
    os LowCardinality(String),
    os_version LowCardinality(String),
    device_type LowCardinality(String), -- desktop | mobile | tablet | other
    screen LowCardinality(String),
    language LowCardinality(String),

    country FixedString(2),
    region LowCardinality(String),
    city LowCardinality(String)
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(created_at)
ORDER BY (website_id, event_type, toStartOfHour(created_at), created_at, visit_id)
SETTINGS index_granularity = 8192;
