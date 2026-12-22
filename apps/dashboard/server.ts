import type { NitroServerEntry } from "nitro/types";

// Nitro's server entry: options only, the app's own routes stay in src.
export default {
  node: {
    // Node ends a request after 5 minutes, but 200 MB of import can take longer to arrive.
    requestTimeout: 60 * 60 * 1000,
  },
} satisfies NitroServerEntry;
