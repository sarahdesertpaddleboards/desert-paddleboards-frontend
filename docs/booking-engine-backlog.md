# Booking engine — backlog from the Sarah walkthrough (Dec 14 2026)

Everything raised in the recorded walkthrough with Sarah, sorted by what makes
sense to do and when. Pilot = **Mountain Bridge, Jan 19**. All work stays on
`feature/booking-engine` / preview until the go-live switch.

## ✅ Already done (confirmed in the demo)
- Sell online (public **or** link-only/community), confirmation email, attendee
  manifest, refund to card, credit (gift code), seats auto-free.
- **Refund by ticket count** — Sarah's "2 of 4" case worked live (seats freed
  correctly). This is now *better* than FareHarbor, which Sarah said can't split
  tickets.

## 🤝 Decisions made in the call
1. **Rename "shift" → "event"** everywhere in the tool ("shift sounds like you're
   clocking in").
2. **One "Taxes & fees" line** at checkout (not two), with a helper note that it
   covers sales tax + online booking/payment processing. Sarah's worried two
   lines read like we're nickel-and-diming.

---

## Tier 1 — Before the Jan 19 pilot (customer-facing, mostly small)
These all live on the checkout page — a tight first batch.

1. **Cancellation policy + waiver/terms links at checkout.** Right now the box
   just says "accept liability & participation terms" with nothing to read. Add
   the **"credit, no refund within 24h"** policy text and real links to the
   waiver/terms. *(Note: our legal pages are drafted, not lawyer-reviewed — Sarah
   accepted that for the pilot.)*  — small.
2. **Single "Taxes & fees" line + helper text.** Agreed decision above. — small.
3. **Phone-field helper note.** "We'll only use this for weather updates & class
   changes" — so people actually fill it in (Sarah needs it to reach no-shows
   when a class is rained out). — tiny.
4. **Native revenue tracking in GA4 + Meta.** Fire the purchase event (with value)
   on a successful native booking, so pilot sales show up alongside FareHarbor and
   we don't lose revenue attribution during the transition. — medium. *(Nick)*
5. **Non-US ZIP / international cards in Square.** Canadians have struggled before.
   Investigate how Square's card field handles non-US postcodes and whether we
   need to relax the ZIP requirement. Mountain Bridge is local, so likely not a
   hard pilot blocker, but worth checking early. — medium (investigate first).

## Tier 2 — Agreed, can trail just behind the pilot
6. ✅ **Rename shift → event** across the staff UI (labels, buttons, headings).
   DONE (commit 09c169f) — all user-facing text now says "event"; routes, data
   model and the SMS opt-in consent copy left as-is. Not pilot-blocking.
7. **Venue dropdown on the event form.** Pick an existing venue instead of typing
   it; the field currently has no dropdown. — medium.
8. **Clearer split on the event sheet** between "on sale / who's booked" and the
   staffing section. Minor polish — Nick wants it kept on one page. — low.

## Tier 3 — Post-pilot / bigger builds
9. **"What to bring / what to expect" in confirmation emails.** Pull the per-event
   prep notes out of FareHarbor (Claude can scrape them) into a notes field that
   the confirmation email includes. — medium.
10. **Multi-date event creation.** Add several dates with the same details at once
    (e.g. Marriott's 4 upcoming dates) instead of posting each separately. —
    medium/large.
11. **Multiple ticket products per event.** Sell e.g. poolside vs chairside seats
    in one event (chairside is selling well). Needs a data-model change. — large.
12. **Transition FareHarbor gift certificates** (<10 customers with balances). At
    full cutover: find unused balances and reissue as new-system gift codes. For
    now it's "call us and we'll sort it." — small, but only at cutover.

## Sarah's own to-dos (not dev work)
- Update the **Agispar venue photo** (current one's unflattering).
- Verify **Square → Chase payout reconciliation** before go-live — how funds land
  and who watches them.
- Point **Viator / TripAdvisor** at the new website instead of FareHarbor (they
  take 20–30% and currently pull availability via FareHarbor).

## Parked / not now
- **Customer texting (Twilio).** Stays email-only — our Twilio approval is for
  staff job notices, and customer messaging needs a separate, stricter sign-off.
- **Per-ticket *credit*** (as opposed to refund). Credit stays full-order; Sarah
  said even FareHarbor doesn't split these, so low value.

---

### Suggested order
Do **Tier 1 items 1–3 as one checkout-polish batch** (all small, all on the same
page, all customer-facing and pilot-relevant) → then **revenue tracking (#4)** →
then the **shift→event rename (#6)**. Items 5, 7+ as capacity allows before/after
the pilot.
