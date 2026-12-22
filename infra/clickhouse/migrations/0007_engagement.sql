-- Engagement reports (event_type 6): how long a pageview was in use and how far it was scrolled.
-- Every value is what was added since the pageview's previous report, so plain sums are right however
-- many reports a page sends. No id ties the reports of one pageview together: it would link visitor ids
-- that the salt rotation keeps apart.
ALTER TABLE analytics.events
    ADD COLUMN IF NOT EXISTS engaged_ms UInt32 DEFAULT 0,
    -- Percentage points of the page's height.
    ADD COLUMN IF NOT EXISTS scroll_depth UInt8 DEFAULT 0,
    -- 1 on a pageview's first report, else 0.
    ADD COLUMN IF NOT EXISTS engaged_views UInt8 DEFAULT 0;

-- An engagement report is not activity of its own (its visitor may not even match the pageview's, after a
-- change of network), so the rollup's events, visitors and visits leave it out.
ALTER TABLE analytics.hourly_stats_mv MODIFY QUERY
SELECT
    website_id,
    toStartOfHour(created_at) AS bucket_hour,
    event_type,
    count() AS events,
    uniqState(visitor_id) AS visitors,
    uniqState(visit_id) AS visits
FROM analytics.events
WHERE event_type != 6
GROUP BY website_id, bucket_hour, event_type;
