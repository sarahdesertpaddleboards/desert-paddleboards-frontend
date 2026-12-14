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

- [x] **Which Square account & bank.** Account = **Blue Wave Experiences**,
      bank = **Chase**. ⚠️ *Reconciliation: nobody today — Sarah to check how
      Square payouts land in Chase and who eyeballs them.*
- [x] **Cancellation & refund policy.** *No refund within 24h of the event, but
      we usually give credit instead.* Calls/texts/WhatsApp are handled by
      **Shellie** on the Google Voice number (Sarah assists). The confirmation
      email + refund tool already follow this. Left: confirm the checkout page
      wording matches.
- [x] **Does the customer pay the booking fee?** **Yes — customer pays the ~6%.**
- [x] **Which ONE event/venue goes first.** **Mountain Bridge, Jan 19** —
      private (FareHarbor only, not on the website), **nothing sold yet**. Low
      volume, good pilot. Registration was shared as desertpaddleboards.com/mountainbridge.
- [x] **Waiver & terms wording.** Use the same as FareHarbor; not lawyer-reviewed,
      Sarah accepts that for the pilot.
- [~] **Revenue reporting.** Decision: **report ALL revenue sources** (native +
      FareHarbor) in GA4 + Meta. To do: make sure native checkout fires the
      purchase/revenue events so attribution isn't lost in the transition.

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
