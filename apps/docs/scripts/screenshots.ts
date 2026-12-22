// Captures the dashboard screenshots in src/assets/screenshots. See README.md.
import { chromium, type Locator } from "playwright-core";

const base = process.env.BEACON_URL ?? "http://localhost:3000";
const email = process.env.BEACON_EMAIL;
const password = process.env.BEACON_PASSWORD;
const outDir = new URL("../src/assets/screenshots/", import.meta.url);

// Uses the Chrome you already have installed, so Playwright downloads no browser.
const browser = await chromium.launch({ channel: "chrome" });
// A fixed timezone, so forms that default to the browser's zone look the same for everyone.
const display = {
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 2,
  colorScheme: "light",
  timezoneId: "Europe/London",
} as const;
const context = await browser.newContext({
  ...display,
  // Headless Chrome says "HeadlessChrome", which would show up under Profile → Active sessions.
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
});
const page = await context.newPage();

/** Screenshots the viewport, or `target` with a margin around it. */
async function shot(name: string, target?: Locator) {
  await page.waitForLoadState("networkidle");
  // Let charts and dialogs finish their entry animations.
  await page.waitForTimeout(1200);
  const path = new URL(`${name}.png`, outDir).pathname;

  if (target) {
    const box = await target.boundingBox();

    if (!box) {
      throw new Error(`${name}: target is not visible`);
    }

    const pad = 24;
    const x = Math.max(box.x - pad, 0);
    const y = Math.max(box.y - pad, 0);
    await page.screenshot({
      path,
      clip: {
        x,
        y,
        width: Math.min(box.width + pad * 2, 1280 - x),
        height: Math.min(box.height + pad * 2, 800 - y),
      },
    });
  } else {
    await page.screenshot({ path });
  }

  console.log(`✓ ${name}.png`);
}

/** Opens a dialog with the button named `button`, captures it, and closes it. */
async function dialogShot(name: string, button: string) {
  await page.getByRole("button", { name: button, exact: true }).click();
  await shot(name, page.getByRole("dialog"));
  await page.keyboard.press("Escape");
  // Escape leaves a focus ring on the trigger button.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
}

const card = page.locator("[data-slot=card]");

await page.goto(`${base}/setup`);

if (new URL(page.url()).pathname === "/setup") {
  await shot("setup", card);
  console.log("Finish setup and add the demo data, then run this again.");
  await browser.close();
  process.exit(0);
}

if (!email || !password) {
  throw new Error("Set BEACON_EMAIL and BEACON_PASSWORD to a superadmin.");
}

await page.goto(`${base}/login`);
await shot("login", card);
await page.getByLabel("Email").fill(email);
await page.getByLabel("Password", { exact: true }).fill(password);
await page.getByRole("button", { name: "Sign in", exact: true }).click();
await page.waitForURL(`${base}/`);

await shot("websites");
await dialogShot("create-website", "Add website");

// The first website in the sidebar is the one the demo data was seeded into.
const href = await page
  .locator('a[href^="/websites/"]')
  .first()
  .getAttribute("href");
const site = `${base}${href}`;

await page.goto(`${site}?tab=overview&range=30d`);
await shot("overview");
await dialogShot("annotate", "Annotate");
await dialogShot("export", "Export");
await page.getByRole("tab", { name: "Pages" }).evaluate((el) => {
  const breakdowns = el.closest<HTMLElement>("[data-slot=card]")!;
  // Room for the sticky date-range toolbar.
  breakdowns.style.scrollMarginTop = "88px";
  breakdowns.scrollIntoView({ block: "start" });
});
await shot("breakdowns");

await page.goto(
  `${site}?tab=overview&range=30d&compare=true&filters=${encodeURIComponent('{"referrer":"google.com"}')}`,
);
await shot("overview-filtered");

await page.goto(`${site}?tab=events&range=30d`);
await shot("events");

await page.goto(`${site}?tab=goals&range=30d&compare=true`);
await shot("goals");

await page.goto(`${site}?tab=revenue&range=30d`);
await shot("revenue");

await page.goto(`${site}?tab=funnels&range=30d`);
await shot("funnels");
await dialogShot("funnel-dialog", "New funnel");

await page.goto(`${site}?tab=live`);
await shot("live");

await page.goto(`${site}?tab=vitals&range=30d`);
await shot("web-vitals");

for (const [name, title] of [
  ["web-vitals-deploy", "Before and after a deploy"],
  ["web-vitals-causes", "Behind the slow scores"],
] as const) {
  const vitals = card.filter({ hasText: title });

  await vitals.evaluate((el) => {
    // Room for the sticky date-range toolbar.
    el.style.scrollMarginTop = "112px";
    el.scrollIntoView({ block: "start" });
  });
  await shot(name, vitals);
}

await page.goto(`${site}?tab=journeys&range=30d`);
await shot("journeys");

await page.goto(`${site}?tab=retention&range=90d`);
await shot("retention");

await page.goto(`${site}?tab=settings`);
await shot("website-settings");
const shareUrl = await page
  .getByText(/\/share\//)
  .first()
  .textContent();

for (const [name, path] of [
  ["alerts", "/settings/alerts"],
  ["api-keys", "/settings/api-keys"],
  ["users", "/settings/users"],
  ["account", "/settings/account"],
  ["settings-tracking", "/settings/general/tracking"],
  ["settings-privacy", "/settings/general/privacy"],
  ["settings-email", "/settings/general/email"],
  ["system", "/settings/system"],
] as const) {
  await page.goto(`${base}${path}`);
  await shot(name);

  if (name === "alerts") {
    await dialogShot("alert-dialog", "New alert");
  } else if (name === "api-keys") {
    await dialogShot("api-key-dialog", "Create API key");
  }
}

if (shareUrl) {
  // A fresh context, so the page looks the way a signed-out visitor sees it.
  const visitor = await browser.newContext(display);
  const sharePage = await visitor.newPage();
  await sharePage.goto(`${shareUrl.trim()}?range=30d`);
  await sharePage.waitForLoadState("networkidle");
  await sharePage.waitForTimeout(1200);
  await sharePage.screenshot({
    path: new URL("share.png", outDir).pathname,
  });
  console.log("✓ share.png");
}

await browser.close();
