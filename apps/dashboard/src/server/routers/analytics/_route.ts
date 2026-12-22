import { deployImpact } from "./deploy-impact";
import { events } from "./events";
import { liveStream } from "./live-stream";
import { metrics } from "./metrics";
import { overview } from "./overview";
import { realtime } from "./realtime";
import { timeseries } from "./timeseries";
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
};
