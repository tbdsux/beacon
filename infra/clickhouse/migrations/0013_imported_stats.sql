-- History imported from GA4, Plausible or Umami, as daily totals. It stays out of analytics.events and
-- hourly_stats because it has no visitor or visit ids to count with.
CREATE TABLE IF NOT EXISTS analytics.imported_stats (
    website_id UUID,
    import_id UUID,                   -- app.imports.id; an import is deleted by it
    step UInt32,                      -- The import step that wrote the row; a retry first removes unfinished ones
    date Date,                        -- A day in the source's own timezone
    dimension LowCardinality(String), -- '' for the day's totals, else a breakdown (pages, countries, ...)
    value String,
    visitors UInt64,                  -- Unique within the day only, so adding days up counts returning people again
    count UInt64,                     -- Pageviews, events or visits, as the breakdown counts them
    visits UInt64,                    -- This and the columns below: totals rows only
    bounces UInt64,
    duration UInt64                   -- Seconds, all visits together
)
ENGINE = MergeTree
PARTITION BY toYear(date)
ORDER BY (website_id, dimension, date, import_id);
