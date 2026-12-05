import { tmpdir } from "node:os";
import { join } from "node:path";

/** Shared with the worker (same volume in Docker). */
export const exportsDir = () =>
  process.env.EXPORTS_DIR ?? join(tmpdir(), "beacon-exports");
