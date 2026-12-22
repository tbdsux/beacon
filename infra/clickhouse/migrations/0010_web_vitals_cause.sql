-- What was behind the score: the element (a data-beacon-label or a short selector), the image an LCP
-- waited for, and whether an INP came from the pointer or the keyboard. Empty from older trackers,
-- for TTFB, and when the element was already gone.
-- CLS and INP are sent again as they grow, so queries take these from the row with the largest value.
ALTER TABLE analytics.web_vitals
    ADD COLUMN IF NOT EXISTS target String DEFAULT '',
    ADD COLUMN IF NOT EXISTS target_url String DEFAULT '',
    ADD COLUMN IF NOT EXISTS interaction_type LowCardinality(String) DEFAULT ''; -- pointer | keyboard
