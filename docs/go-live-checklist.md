# Going live with our own booking — what to OK and test first

**For Sarah & Nick.** Read before we switch any event off FareHarbor.

The booking engine is **built and working on the test site** — scheduling,
public/link-only events, the calendar, checkout, discount codes, gift
certificates, price overrides, date-sync. That part is solid.

But **we have never taken one real dollar through it**, and a few things a live
event needs every week aren't finished yet. Slow season is the right time to
switch — *carefully*. Live events are still running weekly, so one broken
booking is a real customer, not a test.

The rule: **don't replace FareHarbor in one go. Pilot one event, prove the
money and the paperwork, then widen.**

---

## 1. Showstoppers — must be DONE and tested before one real booking

These aren't opinions; they're things the current system can't do yet.

- [ ] **Real payments turned on and tested.** Right now checkout runs in Square
      **sandbox** (fake money). Going live needs the production Square account,
      token and location set as secrets (**Nick does this**), then a **real card
      charged and refunded** end to end, and the money seen landing in Sarah's
      Square balance / bank.
- [x] **Sarah can see who booked.** BUILT — the shift's "On sale online" card now
      lists every attendee (name, email, phone, qty, paid) and a live headcount.
      *Still to do: eyeball it against a real paid booking.*
- [x] **Refunds / cancellations have a tool.** BUILT + tested on the test site —
      per attendee, Sarah can refund to the card (full or partial) or **give
      credit** (a gift code for a future booking, seat frees up), and the customer
      is emailed either way. Matches the "someone calls/texts, we sort it" flow.
      *Still to do: Sarah writes down the policy (below), and we test a real card
      refund once production Square is on.*
- [x] **The customer gets a confirmation.** BUILT — a paid booking now emails the
      customer their event details + the cancellation policy. *Still to do: send
      one real confirmation once Resend + Square are live and read it on a phone.*
- [ ] **Tax rate is correct per venue.** Each event charges one tax rate. Arizona
      TPT differs by **city and by activity** — confirm the right rate for each
      venue with the bookkeeper, don't assume one number fits all.

## 2. Sarah's calls to make (only she can OK these)

- [ ] **Which Square account & bank** the money lands in, and who reconciles it.
- [~] **Cancellation & refund policy.** Sarah's stated it: *no refunds within 24h
      of the event, but we usually give credit instead.* The confirmation email +
      refund tool already follow this. Left to do: confirm the wording shown at
      checkout matches, and who handles the calls/texts/WhatsApps.
- [ ] **Does the customer pay the booking fee, or do we absorb it?** (The ~6%.)
- [ ] **Which ONE event/venue goes first** as the pilot — ideally a low-volume
      one, not a near-sellout.
- [ ] **Waiver & terms wording.** There's a waiver tickbox at checkout, but our
      legal pages are **drafted, not lawyer-reviewed** — Sarah accepts that risk
      or gets them checked.
- [ ] **Revenue reporting.** Today GA4/Meta revenue comes from FareHarbor. Decide
      whether native sales need to show up in those numbers (or the reports go
      dark for pilot events).

## 3. The test run — do this together before real money

On the **test site + sandbox** (no real cards), the two of you click through:

- [ ] Buy a ticket start to finish with a **Square test card** → confirmation →
      it shows in the staff tool → money shows in sandbox.
- [ ] **Refund** that test booking and confirm the seat frees up.
- [ ] Buy the **last seat** → event shows sold out, no oversell.
- [ ] Apply a **discount code** and a **gift certificate**.
- [ ] Do it all **on a phone** (most customers book on mobile).
- [ ] A **link-only community event**: book via the link, confirm it's hidden
      from the public calendar.
- [ ] **Edit an event's date** → confirm the ticket page moves with it.

## 4. Safe rollout — the pilot

1. Build the three showstopper gaps (manifest, confirmation email, refund
   button) — or agree a manual workaround Sarah's happy to run for the pilot.
2. Turn on production Square (Nick) and apply the database migrations to the
   **live** staff database. **Pick ONE pilot event.**
3. Sell that **one** event natively. **Keep everything else on FareHarbor.**
   Never sell the same session on both at once (double-booking risk).
4. After it runs: reconcile the money, confirm every customer got their email,
   check the manifest matched who showed up. Only then widen to more venues.
5. Keep FareHarbor as the fallback until a few real events have gone through
   clean.

---

### The one question to ask Sarah

> "A customer pays us for a sold-out float, then needs to cancel three days
> before. Walk me through exactly what happens — who refunds them, how they're
> told, and how we know who's still coming. If we can't answer that cleanly, we
> pilot one event first."

If that has a clean answer, we're close. If it doesn't, that's the work left.
