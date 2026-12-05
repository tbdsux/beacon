"use client";
import { useEffect } from "react";
import { type BeaconConfig, init } from "./index.js";

/**
 * Starts Beacon on mount, so a server layout (e.g. Next.js `app/layout.tsx`) can render it
 * without its own client wrapper. Render it once; later prop changes are ignored.
 */
export function Beacon(props: BeaconConfig): null {
  useEffect(() => init(props));

  return null;
}
