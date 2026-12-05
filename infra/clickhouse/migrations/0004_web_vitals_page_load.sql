-- Browsers send a page's vitals again when CLS or INP grow after the first report. Rows from one page
-- load share page_load_id, and queries keep each metric's largest value per page load.
-- Rows written before this column existed were sent once per page load: the default (computed on read
-- for them) gives each one its own key.
ALTER TABLE analytics.web_vitals
    ADD COLUMN IF NOT EXISTS page_load_id String
    DEFAULT concat(toString(visit_id), '-', toString(toUnixTimestamp64Milli(created_at)));
