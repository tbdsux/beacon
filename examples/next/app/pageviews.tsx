"use client";
import { page } from "@tbdhdev/beacon-sdk";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

// Router-driven pageviews: one page() per route change. If Next has not streamed the new <title>
// in yet, the SDK waits for it.
export function Pageviews() {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => page(), [pathname, search]);

  return null;
}
