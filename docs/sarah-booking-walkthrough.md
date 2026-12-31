# New booking system — hands-on walkthrough for Sarah

**Read this first:** everything below happens on the **test site** with a
**fake (sandbox) credit card**. Nothing here touches the live website, real
customers, or real money. The goal is for you to go through the exact journey a
customer and you will take, so you're confident *before* we switch anything on
for real.

The real pilot (Mountain Bridge, Jan 19) will be these same steps, just on the
live site once we flip it on together.

Allow ~15 minutes. Use a **real email you can check** (so you can see the emails
land). Times are always **Arizona time**.

---

## Part 1 — Log in (1 min)

1. Open: **https://feature-booking-engine.desert-paddleboards.pages.dev/staff/login**
2. Type your email, hit send. A "log in" email arrives — click the link in it.
3. You land on your **Schedule**. (This is the test copy of the staff tool — it
   looks exactly like the real one.)

---

## Part 2 — Put an event on sale (3 min)

1. On the Schedule, click **Post a shift** (or go to
   `…/staff/admin/shifts/new`).
2. Fill in the top like any shift: **title** (e.g. "TEST — Floating Soundbath"),
   **date & time**, and a **venue**.
3. Scroll down to the box titled **"Sell tickets on the website."**
4. Tick **"Customers can book & pay for this online."** More fields appear:
   - **Product** — pick the experience (for the pilot, the Mountain Bridge
     soundbath). This sets the default price and tax.
   - **Seats for sale** — how many tickets (e.g. 10).
   - **Price per ticket** — pre-filled from the product; change it if you want.
   - **Who can see it** — two choices:
     - **"Show it on the public calendar"** → anyone can find and book it on the
       website.
     - **"Link only — don't show it on the calendar"** → it's bookable, but only
       people you send the link to see it. **Use this for Mountain Bridge** and
       other private/community events.
5. Click **Save**. The shift is created with a booking page behind it.

---

## Part 3 — Book it as a customer (4 min)

1. Open the shift you just made (click it on the Schedule).
2. Find the **"On sale online"** card. Click **Copy link** (or **Open ↗**) — this
   is the page a customer uses.
3. On that booking page, enter a **name** and a **real email you can check**,
   tick the **waiver**, and enter the **TEST card**:
   - Card number: **4111 1111 1111 1111**
   - Expiry: any future date, e.g. **12 / 28**
   - CVV: **111**
   - ZIP: **94103**
4. Click **Pay**. (Fake money — this is the sandbox.)
5. **Check your email** — a **booking confirmation** arrives with the event
   details and the cancellation note. This is exactly what a customer gets.

---

## Part 4 — See who booked (1 min)

1. Back in the shift, in the **"On sale online"** card, look at **"Who's
   booked."**
2. You'll see the booking: **name, email, phone, how many tickets, and what they
   paid.** This is your attendee list — the thing FareHarbor gives you today.

---

## Part 5 — Refund or give credit (3 min)

1. Next to the attendee, click **"Refund / credit."**
2. You get three choices — this is the part to get a feel for:
   - **Refund to card (full)** — click **"Refund $XX.XX."** Money goes back to
     their card.
   - **Refund to card (partial)** — type a smaller amount in the box first, then
     refund. *(See the note below about partial refunds.)*
   - **Give credit instead** — no money moves; they get a **credit code** by
     email to use on a future booking. This is the one you'll use most ("we
     usually give credit").
3. Pick one. **Check your email** — the matching **refund** or **credit** email
   arrives. Credit emails show the code; it never expires.

That's the whole loop: **sell → confirm → who's coming → refund or credit.**

---

## Things to know before the real pilot

**Partial refunds are a dollar amount, not "one ticket."**
If someone bought 2 tickets and wants 1 refunded, you type that one ticket's
price into the partial-refund box. Two things to know:
- The customer's email will correctly say the exact amount and that it was a
  *partial* refund.
- But a partial refund **does not** free up a seat or lower the "×2" on your
  attendee list — only a **full** refund or **full** credit frees seats. So if a
  seat genuinely opens up, a full refund/credit is the clean option. *(Nick can
  improve this if per-person refunds turn out to be common.)*

**Credit is always for the whole order** right now — there's no "credit just one
ticket." A credit refunds the full booking as a gift code and frees the seats.

**Emails only, no texts.** Confirmations, refunds and credits all go by **email**
(from sarah@). Customer texting isn't part of this.

---

## Decisions you've made (captured ✅) and what's left

| Decision | Your answer |
|---|---|
| Square account | **Blue Wave Experiences** |
| Bank | **Chase** |
| Who reconciles the money | *Nobody yet — you'll check how it flows in* ⚠️ |
| Refund/credit policy | **No refund within 24 h of the event; usually give credit** |
| Who handles customer calls/texts/WhatsApp | **Shellie**, on the Google Voice number |
| Customer pays the ~6% booking fee? | **Yes, customer pays** |
| Pilot event | **Mountain Bridge, Jan 19** — private (FareHarbor only), nothing sold yet |
| Waiver/terms | Use the same as FareHarbor; not lawyer-reviewed, OK to launch pilot |

**Still to sort before go-live:**
- **Reconciliation** — confirm how Square payouts land in Chase and who eyeballs
  them.
- **Revenue reporting** — make sure native sales show up in GA4 + Meta alongside
  FareHarbor, so we don't lose any revenue tracking during the transition.
- **Checkout wording** — confirm the on-page cancellation text matches the
  "credit, not refund" policy.
- **The actual switch-on** — Nick sets the production Square keys and turns the
  pilot live when you're both ready. Until then, this all stays on the test site.
