# @beacon/docs

The user documentation site, built with [Docpine](https://docpine.tbdh.dev). Pages are Markdown and
MDX files in `docs/`, and the `_meta.ts` in each folder orders the sidebar. The build stops on broken
links, missing anchors and unknown components.

```bash
pnpm --filter @beacon/docs dev      # http://localhost:4321
pnpm --filter @beacon/docs build    # static site in dist/
pnpm --filter @beacon/docs deploy   # build, then upload dist/ to Cloudflare
```

`deploy` publishes the site as the `beacon-docs` Worker with static assets (see
`wrangler.jsonc`). Sign in once with `pnpm --filter @beacon/docs exec wrangler login`, or set
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in CI. Attach a custom domain in the
Cloudflare dashboard under the Worker's **Settings → Domains & Routes**.

## Screenshots

The images in `public/screenshots` come from a real dashboard, captured by
`scripts/screenshots.ts` with Playwright driving your installed Google Chrome (no browser
download). To recapture them after a UI change:

1. Start a fresh stack. A separate project name keeps your own dev data untouched:

   ```bash
   docker compose -p beacon-docs -f docker-compose.dev.yml up -d --build
   ```

2. Run the script once. It captures `setup.png` and stops:

   ```bash
   pnpm --filter @beacon/docs screenshots
   ```

3. In the dashboard, finish setup as **Demo Admin** in an instance named **Acme**, then add the
   demo data the pages show:
   - a website **Acme Store** (`acme.example`, timezone Europe/London, Core Web Vitals on),
     then seed it from the repo root:

     ```bash
     pnpm --filter @beacon/scripts seed -- --days 60 --visitors 9000
     ```

   - three goals (event `purchase`, page `/docs*`, event `signup_clicked`), a funnel (`/` →
     `/pricing` → event `signup_clicked`), an annotation **v2.4.0** with the category `deploy` five
     days ago (the seeded LCP gets worse then), two alerts, two API keys, a viewer and an admin
     user, and an open share link on the website.

4. Put the superadmin's credentials in `apps/docs/.env` (gitignored):

   ```bash
   BEACON_EMAIL=admin@example.com
   BEACON_PASSWORD=...
   ```

5. Send a few pageviews so the Live tab isn't empty. Each user agent counts as a new visitor:

   ```bash
   curl -X POST http://localhost:8080/x/e -A "Mozilla/5.0 (Macintosh) Chrome/140.0" \
     -H "Origin: https://acme.example" -H "Content-Type: text/plain" \
     --data '{"website":"<website-id>","type":"pageview","url":"https://acme.example/pricing","referrer":"https://www.google.com/"}'
   ```

6. Sign out of the dashboard in your browser, so its session doesn't show on the Profile page,
   and run the script again within 5 minutes of the pageviews:

   ```bash
   pnpm --filter @beacon/docs screenshots
   ```

Remove the stack and its volumes afterwards:

```bash
docker compose -p beacon-docs -f docker-compose.dev.yml down -v
```
