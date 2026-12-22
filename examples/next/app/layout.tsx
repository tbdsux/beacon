import { Beacon } from "@tbdhdev/beacon-sdk/react";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { Pageviews } from "./pageviews";

export const metadata: Metadata = { title: "Beacon × Next.js" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav>
          <Link href="/">Home</Link> · <Link href="/pricing">Pricing</Link> ·{" "}
          <Link href="/pricing?plan=pro">Pricing (pro)</Link>
        </nav>
        {children}
        <Beacon
          websiteId="00000000-0000-4000-8000-00000000beac"
          endpoint="/api/e"
          outbound
          downloads
          webVitals
          notFound
          forms
          errors
          autoPageviews={false}
        />
        {/* useSearchParams() needs a Suspense boundary on statically rendered pages. */}
        <Suspense>
          <Pageviews />
        </Suspense>
      </body>
    </html>
  );
}
