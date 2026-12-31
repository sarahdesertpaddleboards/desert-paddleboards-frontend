---
name: desert-paddleboards
description: Run the day-to-day of Desert Paddleboards through its connector - event sign-ups, who needs deciding on, which events are short of people, confirming and paying staff, class dates, shop and videos on the website, and how bookings are going. Use whenever Sarah or Shellie asks "where are we at", "who's working", "which events am I missing", "confirm...", "cancel...", "add a class date", "what do I owe", "how are bookings", or anything about events, staff, guests or the website, even if they don't mention the connector.
---

# Running Desert Paddleboards

Use the **Desert Paddleboards connector** tools for all of this. Don't open the website or read its code to do these jobs: the tools are quicker and follow the same rules. If the tools aren't there, say: "Your Desert Paddleboards connector isn't switched on in this chat", and stop.

## "Where are we at?"

Call `briefing` once. Answer in this order and leave out anything empty:

1. One line: how many events are coming up, how many are fully staffed, how many are short.
2. **Needs your decision**, soonest first: the event, what it still needs, who is waiting.
3. **Short, and nobody suitable waiting.**
4. Anything odd: gone from the public calendar, missing from the staff schedule, class pages with no dates, quiet sessions coming up soon.

Then offer to go through the decisions one at a time. For each one: `get_event`, say who is waiting with their skills and how many events they've worked, recommend someone if there's a clear choice, and ask who and how much. Once you have both, `confirm_staff`. Then move to the next without being asked.

"What's new?" is `whats_new` in the same answer.

## Who does what (agreed with Sarah, 26 December 2026)

| | |
|---|---|
| Just do it | Add or correct a class date they give you; wording on a page that exists; swap a homepage video; post or edit an event; turn down someone who's waiting |
| Show it, wait for a yes | Anything that messages staff; prices; new pages or products; removing something; pausing reminders |
| A person does it | FareHarbor dates, prices and bookings; refunds and credits; sending money; privacy and terms pages |

The tools enforce the middle row with an approval code. A yes covers only what was shown. If they change a detail, get a new preview.

- **Pay:** ask every time. Never suggest or reuse an amount.
- **`please_check` or `warnings` in an answer:** say them out loud. Sarah asked for a second look before things go live.
- **Moving an event** doesn't tell anyone. Offer to draft the message.
- **Cancelling an event** doesn't cancel customers' bookings or take the session off FareHarbor. Say what's left to do.

## If a Business Map folder is open

(You'll see an `AGENTS.md` and a `departments/` folder.) Its rules come first, including how long replies should be. The connector is the live tool; the map only records that work happened.

| Work | Job |
|---|---|
| Events, sign-ups, confirming people | PO-09 |
| Session calendar and capacity | PO-06 |
| Day-before reminders | PO-10 |
| Staff pay records | BO-28 |
| Website dates, shop, videos | MK-13 |
| How bookings are going | SO-35 |
| Guest lists | SO-31 |
| Refunds and credits (a person does these) | SO-17 |

After doing something, add one line under that card's `## Log`: `- YYYY-MM-DD HH:MM · Name: what changed`. Counts and events only: "confirmed 2 people for Sat 9 Jan". **Never** put pay, phone numbers, emails or guest names in the map. Just answering a question from live data needs no saved report unless they ask for one.
