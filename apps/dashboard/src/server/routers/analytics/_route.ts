import { deployImpact } from "./deploy-impact";
import { engagement } from "./engagement";
import { events } from "./events";
import { journeyPages } from "./journey-pages";
import { jsErrors } from "./js-errors";
import { liveStream } from "./live-stream";
import { metrics } from "./metrics";
import { overview } from "./overview";
import { pageJourney } from "./page-journey";
import { realtime } from "./realtime";
import { retention } from "./retention";
import { timeseries } from "./timeseries";
import { topPaths } from "./top-paths";
import { vitalCauses } from "./vital-causes";
import { webVitals } from "./web-vitals";

export const analyticsRouter = {
  overview,
  timeseries,
  metrics,
  events,
  liveStream,
  realtime,
  webVitals,
  vitalCauses,
  deployImpact,
  engagement,
  jsErrors,
  journeyPages,
  pageJourney,
  topPaths,
  retention,
};
