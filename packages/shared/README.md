# @beacon/shared

Constants, types and helpers used by more than one workspace.

**`@beacon/shared`** is safe to use in the browser. It holds the event types, web vitals
metrics, API key scopes and prefix, filter keys and metric types, the funnel step and alert
config schemas, the metrics an alert can watch, and checks for public IPs and webhook URLs.

**`@beacon/shared/server`** is for server code only. It holds the encryption for secrets kept
in Postgres (keyed by `AUTH_SECRET`) and the SMTP mailer and Google client the dashboard and worker
share.

**`@beacon/shared/testing`** is for tests and local checks: a fake Google and Umami server, and a
sample Plausible export.
