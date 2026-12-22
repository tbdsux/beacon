import { events } from "./events";
import { journeyPages } from "./journey-pages";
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
  journeyPages,
  pageJourney,
  topPaths,
  retention,
};
