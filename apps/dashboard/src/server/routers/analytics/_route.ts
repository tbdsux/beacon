import { events } from "./events";
import { liveStream } from "./live-stream";
import { metrics } from "./metrics";
import { overview } from "./overview";
import { pageJourney } from "./page-journey";
import { realtime } from "./realtime";
import { retention } from "./retention";
import { timeseries } from "./timeseries";
import { topPaths } from "./top-paths";
import { webVitals } from "./web-vitals";

export const analyticsRouter = {
  overview,
  timeseries,
  metrics,
  events,
  liveStream,
  realtime,
  webVitals,
  pageJourney,
  topPaths,
  retention,
};
