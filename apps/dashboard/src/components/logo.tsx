import { cn } from "@/lib/utils";

/**
 * Beacon mark: hugeicons InternetAntenna04Icon with the tower dropped and the
 * signal arcs recentred around a filled core. Keep in sync with public/favicon.svg
 * and the PNGs rendered from it (favicon-16x16, favicon-32x32, apple-touch-icon,
 * icon-192, icon-512, icon-maskable-512) and favicon.ico, which packs the 16/32 PNGs.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      className={cn("text-brand size-4 shrink-0", className)}
      aria-hidden
    >
      <circle cx="12" cy="12" r="2.25" fill="currentColor" stroke="none" />
      <path d="M16.96 9c.66.87 1.04 1.9 1.04 3s-.38 2.13-1.04 3M7.04 9C6.38 9.87 6 10.9 6 12s.38 2.13 1.04 3" />
      <path d="M20.32 7C21.38 8.43 22 10.15 22 12s-.62 3.57-1.68 5M3.68 7C2.62 8.43 2 10.15 2 12s.62 3.57 1.68 5" />
    </svg>
  );
}
