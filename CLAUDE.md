# CLAUDE.md — Desert Paddleboards website

Context for Claude Code working in this repo. (No secrets here — they live in
GitHub Actions secrets. A separate private handoff doc covers account access.)

## What this is
The **Desert Paddleboards** marketing + booking website for Sarah Williams
(floating soundbaths, water-fitness classes, paddleboard rentals/adventures,
events, merch — Arizona). It's the discovery/SEO funnel and shop; **bookings
happen on FareHarbor**, merch checkout on **Stripe**.

## Stack
- **React 19 + TypeScript**, built with **Vite 7** + **`vite-react-ssg`**
  (every page is pre-rendered to static HTML — SSG, not SSR; no Node server in
  prod). NOT Next.js/WordPress.
- **react-router v6** · **Tailwind CSS v4** · **TanStack Query**
- Package manager: **pnpm**. Node 22.
- Hosted on **Cloudflare Pages**; a Cloudflare **Pages Function**
  (`functions/experiences/upcoming.js`) proxies the live FareHarbor sessions
  feed.

## Commands
- Install: `pnpm install`
- Dev: `VITE_API_BASE_URL=/ pnpm dev` (localhost:5173)
- Build (what CI runs): `VITE_API_BASE_URL=/ pnpm build`
- **Always build after changes to catch type errors.** For visual checks, run dev.

## Deploy
- **Push to `main` → GitHub Actions builds and deploys to Cloudflare Pages
  (~2–3 min).** No manual deploy step.
- Live (parallel-run): `desert-paddleboards.pages.dev`. Canonical/production
  domain `desertpaddleboards.com` (DNS cutover off GoDaddy still pending).
- Public IDs (GA4 `G-1KGN416Q9C`, Meta Pixel `616926074762012`, Maps browser
  key, Map ID) are fine in code/workflow. **Never commit real secrets**
  (Places API key, Cloudflare token) — those are GitHub Actions secrets.

## Project layout
- `src/pages/` — one file per route. Dynamic: `locations/[slug].tsx`,
  `blog/[slug].tsx` (see `getStaticPaths` in `src/App.tsx` for prerendering).
- `src/components/` — shared UI: `LocationFinder` (hero + map + venue finder),
  `SessionCalendar`, `FeaturedEvent`, `FareHarborButton`, `Analytics`, Header,
  Footer, `Seo`, `JsonLd`.
- `src/data/` — content/data:
  - `locations.ts` — FareHarbor venues = generated catalog
    (`fareharbor-items.generated.json`) merged with an editorial overlay
    (`LOCATION_OVERLAYS`). New FareHarbor venues with coords auto-surface.
  - `city-classes.json` — city-run classes **and** featured FareHarbor events
    (Witches Regatta). A `fareharborItemId` makes an entry book via FareHarbor
    ("Book") instead of an external city link ("Register"). CMS-editable.
  - `blog-posts.ts`, `shop.json`, `videos.json`, `legal-content.ts`,
    `location-content.ts`.
- `src/lib/` — `analytics.ts` (GA4 + Meta Pixel + `trackEvent`), `sessions.ts`
  (`useMergedSessions` = FareHarbor feed + city classes), `utm.ts`, `jsonld.ts`.
- `functions/experiences/upcoming.js` — live FareHarbor feed (Cloudflare
  Function).
- **Staff scheduling tool** (`/staff`, ConnectTeam replacement): UI in
  `src/staff/`, API in `functions/staff-api/` + `server/staff/`, D1 schema in
  `migrations/`. Private, noindexed, own shell. Full guide: `docs/staff-tool.md`
  (local dev = `pnpm staff:api` + `pnpm dev`; `staff` branch = Pages preview).
- `scripts/` — build-time generators (SEO data, Google reviews, sitemap).
- `.pages.yml` — Pages CMS config (no-code editing → commits to this repo).

## Conventions & gotchas
- **SSG-safety:** code runs during prerender (Node) AND in the browser. Guard
  browser-only APIs (`window`, `sessionStorage`, Google Maps) with
  `typeof window !== "undefined"` and/or `useEffect`. Don't break the build.
- **Calendar data:** `useMergedSessions()` is the single source for the calendar
  + finder. The live FareHarbor feed only fetches ~2 months ahead (stays under
  Cloudflare's free-plan 50-subrequest cap), so far-future FareHarbor events
  won't auto-appear — add them as static featured events in `city-classes.json`
  with a `fareharborItemId`.
- **FareHarbor timestamps are naive** (no offset); pin to Phoenix `-07:00`
  (Arizona has no DST). City-class times use that offset.
- **Pages CMS drops any field not declared in `.pages.yml`** — if you add a
  field to `city-classes.json`/`shop.json` etc., add it to `.pages.yml` too, or
  keep it in code (like the geocoded venue coords in `city-classes.ts`).
- **Analytics:** events fire through `trackEvent(name, params)` in
  `src/lib/analytics.ts` (forwards to GA4 + Meta with standard-event mapping).
  Booking happens off-site on FareHarbor, so site events are **intent**; true
  bookings/revenue come from FareHarbor's own GA4 integration.
- **SEO:** every page uses `<Seo>` (title/description/canonical/OG) + `<JsonLd>`.
  Keep titles ≤ ~60 chars and descriptions ~120–160.
- **Local dev shows only city classes** on the calendar (the FareHarbor feed is
  a deployed Cloudflare Function) — that's expected, not a bug.

## Day-to-day operations: staffing, FareHarbor, emails
Sarah uses Claude for business ops, not just code. These rules come from real
mistakes. Follow them before answering.

**Staff tool (who's working)**
- **Live data = D1 `dpb-staff`** (id `7801177c-5e8f-4679-b0dd-319df6027cfe`).
  `dpb-staff-preview` is a stale copy from before go-live. **Never** use it
  for rosters, lists or edits. Or call the admin API from Sarah's logged-in
  tab on `desertpaddleboards.com/staff`.
- Pull a fresh roster every time you give Sarah a list. If she says someone is
  on a shift and your data disagrees, re-check the source. Don't argue from
  stale data.
- Confirming someone emails them, and their pay locks. To change pay:
  `decline {notify:false}`, then `confirm` again at the new pay (that sends a
  fresh confirmation). Never guess a pay amount. Ask.
- Editing a shift (PATCH) sends no email.
- **Texting (Twilio) is live for staff only** (toll-free +1 888 839 3550, verified 11 Dec
  2026). Staff who ticked the box get texts as well as emails; replies are emailed to
  sarah@. The approval covers staff notices, **not customers**. See `docs/staff-tool.md`.
- To check who got a shift's emails/texts: the **Messages sent** panel at the bottom of the
  shift page (`/staff/admin/shift?id=…`). Or query `email_log` / `sms_log` by `event_id`.

**FareHarbor**
- Real headcounts come from the dashboard manifest API, called from Sarah's
  logged-in FareHarbor tab:
  `/api/v1/companies/desertpaddleboards/manifest/availabilities/date/YYYY-MM-DD/`.
  Use `customer_count` and `capacity`. Add `show_empty_tables=yes` to see
  sessions with 0 booked.
- The public calendar's `approximate_available_capacity` (our feed's
  `spotsLeft`) reads **0 for everything**, so ignore it. Real open spots are
  `bookable_capacity` on `/items/<id>/availabilities/<pk>/`.
- **Discount codes:** the API's `status` field says "inactive" even for active
  codes. Check **Settings → Discount Codes** in the dashboard for real status.
  Also check each code's item list covers the events being promoted. For
  example, FLOAT5, the website sign-up code, doesn't include Camelback.
- Sarah's Chrome is signed in to FareHarbor, so booking pages show "Please log
  out". To test what a customer sees, use a signed-out browser. Never log her
  out, and never complete a booking.

**Checking links (website, Facebook, Flodesk emails)**
- A link that loads isn't enough. Check that **each button goes where its
  label says**. In the Dec 1, 2026 email, "BOOK MONDAY AT REVEL" went to the
  Hotel Solaya page.
- Flodesk: sent emails have a public view at
  `view.flodesk.com/emails/<id>` (Emails → card ⋯ → View in browser). Pull
  every `href`, test each, and match it to the text and event next to it.
- Check that promo codes in the copy exist, are active, give the discount the
  copy promises, and cover every event mentioned.

**Accuracy**
- If a result looks surprising (every code off, zero spots everywhere, someone
  missing from a shift), confirm it in the real dashboard or UI **before**
  telling Sarah. Say "I haven't verified" rather than state a guess as fact.

## Working style
- After edits: build to verify, then commit + push to `main` to deploy.
- If unsure about a live account/secret/state, ask rather than guess.
