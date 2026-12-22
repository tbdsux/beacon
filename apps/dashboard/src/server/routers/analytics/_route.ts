import { engagement } from "./engagement";
import { events } from "./events";
import { jsErrors } from "./js-errors";
import { liveStream } from "./live-stream";
import { metrics } from "./metrics";
import { overview } from "./overview";
import { realtime } from "./realtime";
import { timeseries } from "./timeseries";
import { webVitals } from "./web-vitals";

export const analyticsRouter = {
  overview,
  timeseries,
  metrics,
  events,
  liveStream,
  realtime,
  webVitals,
  engagement,
  jsErrors,
};
