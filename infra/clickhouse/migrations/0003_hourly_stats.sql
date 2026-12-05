-- Rollup for unfiltered KPI/timeseries queries. Buckets are UTC hours, so sites in
-- half-hour-offset timezones (e.g. Asia/Kolkata) fall back to raw events for exact day edges.
CREATE TABLE IF NOT EXISTS analytics.hourly_stats (
    website_id UUID,
    bucket_hour DateTime('UTC'),
    event_type UInt8,
    events SimpleAggregateFunction(sum, UInt64),
    visitors AggregateFunction(uniq, FixedString(32)),
    visits AggregateFunction(uniq, FixedString(32))
)
ENGINE = AggregatingMergeTree
PARTITION BY toYYYYMM(bucket_hour)
ORDER BY (website_id, bucket_hour, event_type);

CREATE MATERIALIZED VIEW IF NOT EXISTS analytics.hourly_stats_mv TO analytics.hourly_stats AS
SELECT
    website_id,
    toStartOfHour(created_at) AS bucket_hour,
    event_type,
    count() AS events,
    uniqState(visitor_id) AS visitors,
    uniqState(visit_id) AS visits
FROM analytics.events
GROUP BY website_id, bucket_hour, event_type;
