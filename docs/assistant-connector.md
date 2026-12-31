# Assistant connector (`/mcp`)

Lets an admin run the staff tool, website content and bookings by asking their own
Claude or ChatGPT, instead of having it click through the website. It is an MCP server
inside this site: `https://desertpaddleboards.com/mcp`.

Status: live since 31 Dec 2026. Website editing is off until `GITHUB_CONTENT_TOKEN` is set.

## Connecting (Sarah, Shellie)

You need to be an admin in the staff tool (People → Make admin). Do this on a computer.

**Claude:** Settings → Connectors → Add custom connector → paste
`https://desertpaddleboards.com/mcp` → Connect → sign in with your staff email → Allow.
Works on every plan (the free plan allows one custom connector) and then in the phone app
too. On a Team plan the account owner adds it first.

**ChatGPT:** OpenAI's help page (checked 31 Dec 2026) lists custom MCP servers for
Business, Enterprise and Edu, on the web only. It doesn't mention Plus, so assume Plus
can't until someone has tried it.

Optional, for Claude: add the skill in `assistant-skill/desert-paddleboards/`. The
connector works without it; the skill adds the briefing order and the Business Map jobs.

**Disconnecting:** remove it in Claude/ChatGPT. To cut someone off from our side, take
away admin or deactivate them: it stops on their next message.

## What it can do

| Area | Tools |
|---|---|
| Overview | `briefing` |
| Events | `list_events` `get_event` `create_event` `update_event` `cancel_event` |
| People | `confirm_staff` `remove_staff` `list_staff` `save_staff` |
| Pay records | `pay_summary` `mark_paid` |
| Venues, reminders, sync | `venues` `save_venue` `staff_tool_settings` |
| Bookings (read-only) | `bookings_overview` `guest_list` |
| Website visits and sales (read-only) | `website_traffic` |
| Facebook and Instagram ads | `ad_results`, `change_ads`* |
| Website (same files as Pages CMS) | `website_content` `change_class_dates` `save_class` `save_shop_product` `change_videos` `undo_website_change` |

Left out on purpose: refunds and credits, admin rights, payout details, sign-in links,
staffing templates, photos, FareHarbor changes.

### Show first, then do

Anything that messages people, changes a price or removes something returns a preview and
a code (`server/assistant/approvals.js`). It only goes ahead on a second call with the same
details and that code. A code works once, for 15 minutes, for that person, and stops
working if the facts behind the preview changed (someone else was confirmed, the file was edited).
The code proves a preview was made, not that a person read it: Claude and ChatGPT's own
"allow this tool?" prompts are the other half, so leave those on for the change tools.

### Bookings before and after FareHarbor

- **Now:** `bookings_overview` shows FareHarbor sessions with places still open and whether
  anyone has booked. FareHarbor's public data has no head counts or names.
- **After the switch:** both tools read `products`, `booking_sessions`, `orders` and
  `payments`, and start working by themselves once the booking-engine migrations
  (0005-0012) are in the database. If those tables change, update `server/assistant/bookings.js`.

## How it's built

- `functions/mcp.js` checks the token, then hands over to `server/assistant/server.js`
  (tool list, rules given to every assistant) using `@modelcontextprotocol/server`.
- Tools call the **existing** `functions/staff-api/admin/*` handlers in-process as the
  signed-in admin, so the website and the assistant can't drift apart.
- Sign-in: `server/assistant/oauth.js` + `functions/oauth/*` + `functions/.well-known/*`.
  OAuth 2.1 with PKCE on top of the staff magic-link login. Codes are only ever sent to
  claude.ai, claude.com, chatgpt.com or the user's own computer. Tokens are stored hashed;
  1-hour access, 90-day refresh with rotation.
- `assistant_log` records what was changed, by whom. No message text or guest details.
- People are handled 3 at a time because the free Cloudflare plan allows about 50 database
  queries per request.
- Website edits commit to `CONTENT_BRANCH` with `[assistant]` in the message; the usual
  deploy publishes them. "Put it back" only undoes the assistant's own latest change.

Tests: `pnpm test` (runs the real handlers on an in-memory SQLite copy of the schema).

## Going live

**Test copy first**
1. Migration on the test database: `pnpm cf d1 migrations apply dpb-staff-preview --remote --env preview`
2. Push the branch. It deploys to `https://feature-claude-connector.desert-paddleboards.pages.dev`.
3. Add `…pages.dev/mcp` as a connector in Nick's Claude and try it.
   The test copy holds back every email and text except sign-in links (`STAFF_HOLD_MESSAGES`).
   This applies to anything deployed with `[env.preview]`, so booking emails are held there too.

**Website editing** needs a GitHub key. It has to be made while signed in to GitHub as
`sarahdesertpaddleboards`, the account that owns the repo: GitHub's fine-grained keys don't
work for collaborators. Settings → Developer settings → Fine-grained tokens → only
`desert-paddleboards-frontend` → Contents: read and write, nothing else → 1 year (put a
reminder in the calendar). Then, from `desert-paddleboards-frontend/`:
`pnpm cf pages secret put GITHUB_CONTENT_TOKEN --project-name desert-paddleboards`
and redeploy, because a new secret only applies to the next deploy. For the test copy add
`--env preview`; there it writes to a branch called `assistant-content-test`, which has to
exist. Without the key everything else still works.

**Google Analytics** is read with a one-time, view-only approval from a Google login that can
see the property, stored as the `GOOGLE_ANALYTICS_LOGIN` secret. (Service account keys are
blocked by the organisation's Google policy. Leave that on.) To set it up or renew it, in
Google Cloud project `polar-cargo-499509-b6`:
1. Switch on the "Google Analytics Data API".
2. Google Auth Platform: audience **Internal**. Clients → Create client → **Desktop app** →
   download the JSON.
3. From `desert-paddleboards-frontend/`, run `node scripts/connect-analytics.mjs`, sign in as
   admin@desertpaddleboards.com and allow it. The helper checks it works and saves the secret.
4. Delete the downloaded JSON and redeploy.

Without it, `website_traffic` says it isn't connected.

**Facebook and Instagram ads** come straight from Meta with a key stored as the `META_ADS_LOGIN`
secret. (Meta's own ads connector isn't open to this ad account yet.) To set it up or renew it,
signed in to Facebook as an admin of the business that owns the ad account:
1. developers.facebook.com → My Apps → Create app, for the Marketing API, under that business.
2. Business settings → System users → add one with the **Employee** role. Assign it the app, and
   the Desert Paddleboards ad account with **Manage campaigns**. No other ad account.
3. Generate a token for that app: expiry **Never**, and tick only **ads_read** and
   **ads_management**. (With only `ads_read` it can look but never change anything.)
4. From `desert-paddleboards-frontend/`, run `node scripts/connect-meta-ads.mjs`, paste the token
   and type the two spending limits Sarah chose and the
   email Sarah signs in to the staff area with. The helper refuses a key that can do anything beyond ads,
   checks it works and saves the secret. Redeploy.

Guardrails on `change_ads`: only Sarah can use it, with a preview and her yes every time; no campaign above the campaign limit;
nothing that could take the calendar month (spent, plus what running ads can still spend) above
the monthly limit; nothing switched on without an end date; no limit ever blocks a pause. The limits
and the approver live in the secret, so they can only be changed by running the helper again. They cover changes
made here, not ones made in Ads Manager, so also set Meta's own **account spending limit** under
Ads Manager → Billing. That one stops every ad.

Without the key, both tools say ads aren't connected.

**Production**
1. `pnpm cf d1 migrations apply dpb-staff --remote`
2. Merge `origin/staff`, then this branch, into `main`.
3. Sarah connects first; Shellie after a few days.
