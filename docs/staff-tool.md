# Staff scheduling tool (`/staff`)

A ConnectTeam replacement for Sarah's crew: staff log in with a one-time email
link, see upcoming floats/events, apply to work them; Sarah confirms people,
locks in their pay, and marks them paid. Lives inside this repo so it can reuse
the public session calendar, but is fully separate from the marketing site.

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | D1 schema, magic-link login, profile, admin roster + invites | **Live on the preview** (login email tested end to end, 3 Nov 2026) |
| 2 | Shifts: create from the calendar feed or by hand, apply, confirm with pay → confirmation email | **Live on the preview** (3 Nov 2026; confirmation email tested end to end) |
| 3 | Money: payroll (owed by person, mark paid + email, paid history, CSV), staff earnings | **Live on the preview** (3 Nov 2026; payment email tested end to end) |
| 3b | Roles + trailer add-on, calendar auto-posting with staffing templates, staff skills, assign someone new by email | **Live on the preview** (3 Nov 2026; sync posted 23 shifts; invite-by-assign email tested) |
| 3c | Texts alongside email (Twilio): opt-in on profile, confirmation + pay texts, login by text, public `/sms-terms` page | **Code on the preview** (4 Nov 2026); nothing sends until the Twilio secrets are set and the toll-free number is verified |
| 3d | From Sarah's walkthrough (19 Nov 2026): venue directory + private on-site contacts, day-before reminders (lead gets the contact), "taken off the shift" email, add-to-calendar, bulk add people, role explanations, getting-started steps, soundbath template = lead + artist | **Live on the preview** (19 Nov 2026); scheduled reminders need `STAFF_CRON_SECRET` |
| 4 | Change/cancel notices for time changes, remove the dead `/admin` pages, archive the old backend repo | todo |

## Architecture

- **UI:** `src/staff/` — own shell (`StaffLayout.tsx`, not the marketing `<Layout>`),
  pages in `src/staff/pages/`, API client in `src/staff/api.ts`, session state in
  `StaffContext.tsx`. Routes are mounted at `/staff/*` in `src/App.tsx`.
  Pages are pre-rendered only as empty "Loading…" shells (everything renders
  after mount), carry `noindex`, are excluded from the sitemap and blocked in
  `robots.txt`. Nothing links to them from the public site.
- **API:** Cloudflare Pages Functions in `functions/staff-api/` (same origin, so
  the HttpOnly session cookie needs no CORS). Shared logic in `server/staff/`:
  `auth.js` (tokens, sessions, guards), `email.js` (Resend + templates),
  `invite.js`, `shifts.js` (Arizona times, pay parsing, event/application shapes),
  `pay.js` (payroll ledger query + rules), `roles.js` (roles, skills, per-role counts),
  `templates.js` (staffing templates + matching), `sync.js` (calendar auto-posting), `http.js`.
  The calendar session list comes from `src/lib/merge-sessions.ts`, the same pure function
  the public calendar uses (relative imports only, so the Functions bundler can load it). `_middleware.js` resolves the session for every route.
- **Database:** Cloudflare **D1** (SQLite), binding `STAFF_DB`. Schema in
  `migrations/` (`wrangler d1 migrations`). Tables: `staff`, `login_tokens`,
  `sessions`, `events`, `applications`, `email_log`.
- **Email:** Resend REST API, from `STAFF_EMAIL_FROM` (Sarah's address), with
  `reply_to` Sarah. Every send is logged to `email_log`.

### Auth model
- No passwords. `POST /staff-api/auth/request-link` emails a 20-minute, single-use
  link (`/staff/verify?token=…`). The verify page POSTs the token (so link-scanning
  mail filters can't consume it) and receives a 90-day HttpOnly cookie.
- Only people already on the roster get a link; an unknown email or number is told
  it isn't on the staff list (a silent OK left staff waiting on links that never came).
  Max 5 links per person per hour.
- Tokens and cookie secrets are stored **hashed** (SHA-256).
- Invites are the same mechanism with a 14-day token. Admins invite from
  `/staff/admin/people`. "Copy sign-in link" there mints the same 14-day link without
  emailing it, for Sarah to text when someone's email isn't arriving.
- `STAFF_BOOTSTRAP_ADMIN_EMAILS` (comma list) lets the first admins create
  themselves by simply requesting a login link. Set it to Sarah's and Nick's
  emails in each environment, then it can stay (it only matters when the email
  isn't on the roster yet).

### API (phase 1)
| Method | Path | Who |
|---|---|---|
| POST | `/staff-api/auth/request-link` `{email}` | anyone |
| POST | `/staff-api/auth/verify` `{token}` | anyone |
| POST | `/staff-api/auth/logout` | logged in |
| GET / PATCH | `/staff-api/me` | logged in |
| GET / POST | `/staff-api/admin/staff` (list / invite) | admin |
| PATCH | `/staff-api/admin/staff/:id` (name, phone, payout, notes, role, status) | admin |
| POST | `/staff-api/admin/staff/:id/resend-invite` | admin |
| POST | `/staff-api/admin/staff/:id/sign-in-link` | admin |

### API (phase 2: shifts)
| Method | Path | Who |
|---|---|---|
| GET | `/staff-api/shifts` (open shifts + my applications, past included) | logged in |
| POST | `/staff-api/shifts/:id/apply` `{note?}` (needs a complete profile) | logged in |
| POST | `/staff-api/shifts/:id/withdraw` (only before confirmation) | logged in |
| GET / POST | `/staff-api/admin/events?scope=upcoming\|past` / post a shift | admin |
| GET / PATCH / DELETE | `/staff-api/admin/events/:id` (delete only with nobody applied/confirmed) | admin |
| POST | `/staff-api/admin/events/:id/confirm` `{staffId, pay}` (locks pay, emails confirmation) | admin |
| POST | `/staff-api/admin/events/:id/decline` `{staffId}` (decline or remove; no email) | admin |
| POST | `/staff-api/admin/events/:id/cancel` `{notify?, note?}` (cancels; emails everyone confirmed unless `notify:false`; on an already-cancelled shift just sends the notice; never emails the same person twice) | admin |

UI: staff home `/staff`; admin `/staff/admin/shifts` (Schedule), `/staff/admin/shifts/new`
(post, with a picker of the next 60 days of public-calendar sessions not yet posted),
`/staff/admin/shift?id=…` (detail). The detail page uses a query string because Pages
only serves pre-rendered paths; a `/shifts/:id` URL would 404 on a fresh load.

### API (phase 3: money)
| Method | Path | Who |
|---|---|---|
| GET | `/staff-api/admin/pay?year=2026` (owed, upcoming total, paid in that year) | admin |
| POST | `/staff-api/admin/pay/mark-paid` `{applicationIds, note?, notify?}` (one email per person) | admin |
| POST | `/staff-api/admin/pay/undo` `{applicationId}` | admin |

Staff earnings come from `GET /staff-api/shifts` (`mine` already carries pay and paid status).
UI: admin `/staff/admin/payroll` (To pay / Paid tabs); staff `/staff/earnings` plus a
"Your pay" card on `/staff`; "Mark paid" / "Undo" on a past shift's page.

### Phase 3 rules
- Owed = confirmed, not marked paid, shift not cancelled, shift has started.
  "Coming up" = the same for shifts still ahead. Cancelled shifts never show as owed.
- Marking paid is bookkeeping only: Sarah sends the money by Venmo/Zelle/etc. first.
  The note (e.g. "Venmo Nov 9") is shown to the staff member.
- "Email them" (on by default) sends one "Your pay is on its way" email per person,
  listing the shifts and total. Undo clears the paid mark but can't unsend the email.
- A paid person can't be removed from a shift (undo the payment first).
- Years are Arizona time. The Paid tab's per-person totals and CSV are for tax time.

### API (phase 3b: roles, templates, auto-posting)
| Method | Path | Who |
|---|---|---|
| POST | `/staff-api/shifts/:id/apply` `{role, trailer?, note?}` | logged in |
| POST | `/staff-api/admin/events/:id/confirm` `{staffId \| email (+name), role, pay, trailer?}` | admin |
| GET / POST | `/staff-api/admin/sync` (last sync / sync now) | admin |
| GET / POST | `/staff-api/admin/templates` | admin |
| PATCH / DELETE | `/staff-api/admin/templates/:id` (default can't be deleted) | admin |

Shifts carry `roles: [{role, needed, confirmed, applied}]`, `trailerNeeded`, `trailerConfirmed`,
`trailerOpen`, `autoPosted`, `offCalendar`. Create/PATCH take `roles` + `trailerNeeded`
(`staffNeeded` still accepted on create → general staff).
UI: `/staff/admin/templates`; Schedule shows the sync bar and "Sync now".

### Roles and trailer
- Roles: event lead, teacher (yoga/pilates/aerobics), artist (sound bowls/music),
  event staff (`general`). Each shift needs N per role. `events.staff_needed` = sum of roles.
- **Staff only choose Event staff, Artist or Teacher** when they put their name down
  (`APPLY_ROLES`). Event staff covers the lead and general spots, and nobody offers the
  trailer when applying: Sarah picks the event lead and the trailer driver when she confirms,
  using the skills on their profile (shown as "Can do: …" on each applicant). Older
  applications for `lead` are treated as event staff.
- **No preset pay anywhere** (Sarah, 3 Nov 2026: pay varies per person and per event). Templates,
  shifts and the schedule carry no pay; Sarah types each person's pay in the confirm box, and it
  only exists from then on (locked, emailed, on payroll). The `pay_cents` column on
  `event_roles`, `events.default_pay_cents` / `trailer_pay_cents` and
  `applications.trailer_pay_cents` are unused leftovers.
- Trailer driver is an **add-on** tick on one person's role (the driver always works the event
  too). Sarah's one pay amount covers it; the email says "(including the trailer)".
- Staff tick skills on their profile (the 4 roles + trailer). Matching choices are
  highlighted and pre-selected when applying (a lead skill counts as event staff); Sarah sees
  skills on People, on each applicant and in "Add someone".
- One person, one role per shift.

### Calendar auto-posting
- Every public-calendar session (same list as the public calendar) in the next **90 days**
  becomes an open shift, staffed by the first staffing template whose keyword is in the title
  (else the default). Seeded templates: soundbath → lead + artist + general + trailer;
  yoga/pilates/aerobics/fitness → lead + teacher + trailer; default → lead + general + trailer.
  Templates hold roles and trailer only, never pay.
- Runs lazily (Pages has no cron): in the background at most every 30 min when anyone opens
  the staff area or the Schedule, or on demand ("Sync now"). Keys: `fh:<availability pk>`,
  `fhx:<item>:<start>`, `city:<slug>:<start>` in `events.calendar_key` (unique).
- FareHarbor slot moved → shift times follow, unless Sarah edited the times by hand
  (`times_edited`). Deleted calendar shifts go in `calendar_dismissed` and aren't re-posted.
  A session that leaves the calendar flags the shift "Off the calendar" (never auto-cancelled,
  because the FareHarbor feed occasionally drops items).
- Post a shift is now for private / off-calendar events; it also lists calendar sessions with
  no shift (beyond 90 days, dismissed, or skipped by a template).

### Assigning people who haven't applied
- "Add someone directly" on a shift: anyone on the roster, or **someone new by email**. A new
  person is added to the roster and confirmed, and gets one email ("You're on the team") with
  the shift details and a 14-day invite link. Anyone still "invited" (never logged in) gets
  that same combined email instead of the plain confirmation. Confirmation emails say who
  confirmed them (Sarah or Shellie), from Sarah's address.
- Make Shellie an admin on People ("Make admin").

### Text messages (Twilio)
Most staff check their phone, not email, so the key emails also go out as texts.
- **Consent first.** Texts go only to people who tick "Text me shift updates" on their
  own profile (`staff.sms_opt_in`). It is unticked by default and admins can't turn it on
  for someone. Turning it on (or changing the number while on) sends a welcome text with
  the STOP/HELP wording. Replying STOP is handled by Twilio; if a send then fails with
  error 21610 the opt-in is switched off here too.
- **What's texted:** the shift confirmation (not the new-person invite: they haven't
  consented yet), "pay sent", and login links. Login by text: the login page has "Text me
  a link instead"; it matches the number on the profile, however it was typed.
- **Public page for the carriers:** `/sms-terms` (on the main site, prerendered) shows
  the opt-in wording, message types and how to stop. The privacy policy has a "Text
  messages" section with the no-sharing clause. Both are what toll-free verification
  reviewers check.
- Code: `server/staff/sms.js` (`sendSms`, `textStaff`, message text, `toE164`), log in
  `sms_log`, schema in `migrations/0003_sms.sql`.
- Env (set all as **secrets**, per environment, never in `wrangler.toml`: the repo is public):
  `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` (the toll-free number,
  `+1888…`), and optionally `SMS_TEST_NUMBERS` (comma list; when set only those numbers
  get texts, everyone else is logged as `test_mode`). Without the Twilio values nothing is
  sent and each text is logged as `skipped`.
- **Replies** to the staff number are emailed to Sarah (`STAFF_SMS_FORWARD_TO`, default
  sarah@), with reply-to set to the staff member. Twilio posts them to
  `https://desertpaddleboards.com/staff-api/sms/inbound` (set on the number: Messaging →
  "A message comes in" → Webhook, HTTP POST). Requests are checked with Twilio's signature
  (`server/staff/sms-inbound.js`); STOP/START replies also flip `sms_opt_in`, HELP isn't
  forwarded. Logged in `sms_log` as kind `inbound`.
- **Arrival time:** staff arrive **45 minutes before** the start (`ARRIVE_EARLY_MINUTES` in
  `server/staff/shifts.js` and `src/staff/format.ts`). Confirmation and reminder texts say
  "arrive 4:45pm, starts 5:30pm"; emails have an "Arrive by" row; calendar invites start at
  the arrival time; staff and admin shift pages show "Arrive by".
- **Who was sent what:** each shift page (admin) ends with a **Messages sent** panel: every
  confirmation, reminder, removal and cancellation for that shift, by email and text, with
  its status. Texts show **Delivered** / **Didn't arrive** from Twilio's delivery reports
  (`StatusCallback` → `/staff-api/sms/status`, signature-checked, updates `sms_log`).
  Messages carry `event_id` (migration 0010; older ones were backfilled by matching the
  shift title + date). API: `GET /staff-api/admin/events/:id/messages`.
- Twilio account: admin@desertpaddleboards.com. Toll-free **+1 888 839 3550 verified 11 Dec
  2026** for staff notifications only (not customers: customer texts need their own
  approval). Production secrets set 11 Dec. US toll-free can only text US/Canada numbers.
- Pages secrets only apply to new deployments: after changing one, re-run the deploy
  (`gh workflow run deploy-cloudflare.yml --ref main`).

### Venues and private contacts (phase 3d)
- **Venues** (`/staff/admin/venues`, table `venues`): name (matches `events.venue`
  case-insensitively), address, on-site contact name + phone, private notes. "Import a list"
  takes rows pasted from a spreadsheet (venue, address, contact, phone, notes); existing
  venues are updated with non-blank cells. The page lists schedule venues with no entry yet.
- A shift can override address / contact (`events.address`, `contact_name`, `contact_phone`),
  e.g. private events. **Address is shown to staff; the contact never is**: only admins see it
  (shift page "On-site contact · private") and the person in charge gets it in the reminder.
  Shift notes are visible to every applicant, so client phone numbers go in the contact fields.

### Day-before reminders
- Everyone confirmed on a shift starting within 24 hours gets one reminder (email + text if
  opted in): when, where, address, notes (`applications.reminded_at`). Confirmed later = sent
  on the next run. Re-confirming clears it.
- **Person in charge** gets the private contact: the confirmed event lead(s); with no lead, the
  only person if it's one, else the first-confirmed artist, else the first-confirmed person
  (`personInCharge` in `server/staff/reminders.js`).
- Triggered every 30 min by the `dpb-staff-cron` Cloudflare Worker (`workers/staff-cron`,
  deploy with `pnpm cf deploy -c workers/staff-cron/wrangler.toml`), plus lazily (every ≥10
  min) when anyone opens the staff area. The Worker shares the D1 database: it writes a
  random token to `staff_settings.cron_token` and calls `/staff-api/cron/reminders` with it
  (accepted for 10 min), so no shared secret. Admins can also POST that endpoint.
- Sarah can pause them on the Schedule page (`staff_settings.reminders_paused`).

### Other phase 3d behaviour
- Declined applicants are never notified (Sarah: they know they may not be picked). Taking a
  **confirmed** person off an upcoming shift emails/texts them unless Sarah unticks "Let them know".
- Confirmation emails carry "Add to Google Calendar" and an attached `shift.ics`; confirmed
  shifts on the staff home have Google / Apple-Outlook links (`src/staff/calendar.ts`).
- People → "Add a list of people": paste name, email, mobile (any order); added as invited,
  no emails unless "Send invite emails now" is ticked.
- Profile skills have "What's expected?" notes (`ROLE_GUIDE` in `src/staff/roles.ts`; event
  lead from Sarah's Event Manager Playbook, the rest are drafts for Sarah to edit).
- New staff see "Getting started": 1 finish profile, 2 put your name down.
- Floating soundbath template = 1 event lead (tows the trailer) + 1 artist (migration 0004).

### Phase 2 rules (assumptions until Sarah says otherwise)
- One locked pay per person per shift, typed by Sarah at confirm (covers the trailer if they
  drive). Staff never see pay on open shifts.
- Pay is locked once confirmed. To change it, remove the person and confirm again
  (sends a fresh email).
- Staff see "x of y spots open", never other applicants' names. Full shifts can't be
  applied for. A declined person can't re-apply; Sarah can still confirm them.
- Confirmed staff can't withdraw in the app; they reply to the email or text Sarah.
- No emails for applications or time changes yet. Cancelling a shift emails everyone
  confirmed (tick on by default, optional note); a shift cancelled without the notice shows
  "Email confirmed staff it's cancelled" to send it later. Applicants aren't emailed.
- Posting dedupes by FareHarbor availability pk, else by title + start time.

## Local development

```bash
cp .dev.vars.example .dev.vars        # then put your email in STAFF_BOOTSTRAP_ADMIN_EMAILS
pnpm staff:db:local                   # apply migrations to the local SQLite D1
pnpm staff:api                        # wrangler pages dev → http://localhost:8788 (functions + local D1)
VITE_API_BASE_URL=/ pnpm dev          # Vite on :5173, proxies /staff-api → :8788
```

Open http://localhost:5173/staff/login. With `STAFF_ENV=local` and no
`RESEND_API_KEY`, the login/invite link is shown on screen instead of emailed
(also printed in the wrangler terminal). Never set `STAFF_ENV=local` in Cloudflare.

Reset the local database: delete `.wrangler/state/v3/d1` and re-run `pnpm staff:db:local`.

## Environments and deploy

**Live since 23 Nov 2026 at `https://desertpaddleboards.com/staff`** (production, `dpb-staff`).
The preview's data was copied across then; `staff.desert-paddleboards.pages.dev/staff` now
redirects to the live address (`functions/staff/_middleware.js`) and `dpb-staff-preview`
is a test copy with reminders paused. Per-deploy preview URLs still work for testing.

The `staff` branch deploys as a **Pages preview** (GitHub Actions, see
`.github/workflows/deploy.yml`) at `https://staff.desert-paddleboards.pages.dev`,
using the `[env.preview]` section of `wrangler.toml`. `main` is production.

Setup in the Desert Paddleboards Cloudflare account (admin@desertpaddleboards.com).
Run wrangler against that account with `pnpm cf …` (a separate login stored in the
gitignored `.wrangler/dpb-config`; `pnpm cf login --browser=false` to sign in again
and paste the link into a browser signed in to that account).

1. ✅ Databases created (3 Nov 2026), ids in `wrangler.toml`:
   `dpb-staff` (production, WNAM) and `dpb-staff-preview` (WEUR).
2. ✅ Schema applied: `0001` to both; `0002` (roles/templates/auto-post), `0003` (texts) and
   `0004` (venues/reminders) to both (production on 23 Nov 2026). For new migrations:
   ```bash
   pnpm cf d1 migrations apply dpb-staff-preview --remote --env preview
   pnpm cf d1 migrations apply dpb-staff --remote      # before merging to main
   ```
3. ✅ Preview secrets set (3 Nov 2026); production `RESEND_API_KEY` set 23 Nov 2026
   (`--env production`). Twilio values go to production once the number is approved:
   ```bash
   pnpm cf pages secret put STAFF_BOOTSTRAP_ADMIN_EMAILS --project-name desert-paddleboards --env preview
   pnpm cf pages secret put RESEND_API_KEY --project-name desert-paddleboards --env preview
   ```
   - `STAFF_BOOTSTRAP_ADMIN_EMAILS` — `sarah@desertpaddleboards.com,<nick's email>`
   - `RESEND_API_KEY` — from resend.com, with `desertpaddleboards.com` verified there
     (Resend's DNS records sit on the `send.` subdomain and `resend._domainkey`, so
     they don't touch Google Workspace mail).
   - `STAFF_EMAIL_FROM` / `STAFF_EMAIL_REPLY_TO` come from `wrangler.toml` `[vars]`.
   Secrets apply to the *next* deployment: re-run the deploy workflow on `staff`
   (Actions → Deploy to Cloudflare Pages → Run workflow → branch `staff`).
4. ✅ Push `staff` → Actions deploys the preview to `https://staff.desert-paddleboards.pages.dev`.

Do **not** merge `staff` into `main` until the production secrets are set with
`--env production` (the production database and schema already exist).

Resend: desertpaddleboards.com is verified and sends from sarah@. Test emails land in
Gmail's Primary inbox. The admin roster page is `/staff/admin/people`.

## Demo data (preview only)

`scripts/staff-demo/seed.sql` loads five made-up staff, applicants on the next real
soundbath and fitness shifts, and three past "Private Floating Soundbath" shifts (two
owed, one paid) so Schedule, People and Payroll look lived-in for a walkthrough.
`scripts/staff-demo/reset.sql` removes it all, plus any live demo staffer whose email
contains `+demo@`. Seed is safe to re-run.

```bash
pnpm cf d1 execute dpb-staff-preview --remote --env preview --file scripts/staff-demo/seed.sql
pnpm cf d1 execute dpb-staff-preview --remote --env preview --file scripts/staff-demo/reset.sql
```

Sample people use `@demo.invalid` emails and fictional 555-01xx numbers. `sendEmail` and
`sendSms` treat those as sent but never send them (logged as `skipped` /
`demo_address` / `demo_number`), so confirming or paying them in a demo reads normally.

## Data notes
- Payout details are a method (Venmo / Zelle / Cash App / PayPal / check / other)
  plus a free-text handle. The UI tells people never to enter bank or card numbers.
- Times for events keep the Arizona offset (`-07:00`, no DST), matching the
  public calendar.
- Deactivating someone deletes their sessions immediately; their history stays.
