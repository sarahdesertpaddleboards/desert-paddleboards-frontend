# Daily rebuild (keeps past dates off the static pages)

**Status: proposed, not switched on.** Nothing below is active until the
workflow change is pushed to `main`.

## Why

Every page is prerendered to static HTML at build time. The rule in
`src/lib/phoenix-date.ts` hides any date before *today in Phoenix*, but "today"
is the day of the last build. The browser re-applies the rule when the page
loads, so visitors with JavaScript see the right dates. Google, link previews
and the Event JSON-LD only see the static HTML, and that HTML keeps yesterday's
dates until the next deploy.

So the site needs **one rebuild per day, shortly after midnight Arizona time**.
More often is harmless but buys nothing for this rule. A rebuild also refreshes
the FareHarbor snapshot (`upcoming.generated.json`) that seeds the pages.

## Why not a Cloudflare deploy hook

Cloudflare Pages deploy hooks only exist for projects connected to Git in the
Cloudflare dashboard. This project is deployed by GitHub Actions with
`wrangler pages deploy` (direct upload), so there's no deploy hook to call.
A schedule on the existing deploy workflow does the same job and needs no new
secrets: it reuses `CLOUDFLARE_API_TOKEN`.

## The change

In `.github/workflows/deploy.yml`, add a `schedule` trigger:

```yaml
on:
  push:
    branches: [main, staff]
  workflow_dispatch:
  schedule:
    # 00:05 America/Phoenix (UTC-7, no DST) every day, so the prerendered pages
    # drop yesterday's dates. Scheduled runs always build the default branch
    # (main), so this deploys production.
    - cron: "5 7 * * *"
```

## Things to know

- Scheduled runs use `main`, and `--branch=${{ github.ref_name }}` resolves to
  `main`, so each run is a production deploy of whatever is on `main`.
- GitHub can start scheduled runs a few minutes late at busy times. That's fine
  here.
- In a public repo, GitHub turns scheduled workflows off after 60 days with no
  commits. The repo is active, but if pushes ever stop for two months,
  re-enable it from the Actions tab.
- A failed nightly deploy already triggers the "Daily health check" workflow's
  deploy-failure job, so it won't fail silently.
