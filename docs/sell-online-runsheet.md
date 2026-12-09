# Run-sheet — sell an event online (staff tool)

**For Sarah. Preview only for now** (`feature-booking-engine...pages.dev/staff`),
not the live site. This is the native booking engine: customers pay us directly
instead of being sent to FareHarbor.

There is **no separate "sessions" page** — scheduling lives inside **Post a
shift**. One form creates the staff shift *and* the public ticket.

## Put an event on sale (public)

1. **Schedule → Post a shift.**
2. Fill in the shift as usual: title, date, start time, who's needed, trailer.
3. Scroll to **"Sell tickets on the website"** and tick **"Customers can book &
   pay for this online."**
4. Pick the **venue / experience** from the list. Seats and price fill in from
   that venue — change them for this event if you want (e.g. a one-off price).
5. Choose where it's bookable:
   - **Show it on the public calendar** — anyone can find and book it.
   - **Link only — don't show it on the calendar** — for community events: guests
     book through the share link, but it's hidden from the public calendar.
6. **Post shift.**

That's it. The event now shows on the public calendar with a **Buy ticket**
button, and its own checkout page.

## The links (what you were looking for)

Open the shift (Schedule → tap it). The **"On sale online"** card shows:

- **Price**, and **Sold / capacity** as tickets sell.
- The **share link** — **Copy link** to paste into an email or post, or
  **Open ↗** to see the customer's checkout.
- **Add a discount-code link →** — go to the **Links** tab (top nav) to build a
  link with a discount code baked in.

## Private & community events — three cases

- **No online booking at all** (fully private): leave "Customers can book & pay"
  **unticked**. Shows on the staff schedule only; no ticket page.
- **Community event that takes online bookings but isn't advertised**: tick it on,
  then choose **"Link only"**. You get a share link to send to their guests; it
  stays off the public calendar.
- **Public ticketed event**: tick it on, choose **"Show it on the public
  calendar."**

## Notes / limits (v1)

- Price lives on the venue by default; whatever you type in the form is this
  event's price.
- Tax and the booking fee are added at checkout — the price you set is the
  ticket price.
- If you change an on-sale event's **date** later, re-post it rather than just
  editing (the sale session doesn't move yet).
- Preview uses the **test** database and a **sandbox** card. Nothing here
  charges a real card or touches the live site.
