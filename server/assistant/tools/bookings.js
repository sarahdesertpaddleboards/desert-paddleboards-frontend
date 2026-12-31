/** Watching bookings. Read-only: refunds and credits are always done by a person on the website. */
import * as z from "zod/v4";
import { HttpError } from "../../staff/http.js";
import { mergeSessions } from "../../../src/lib/merge-sessions.ts";
import { fareharborPlaces, fetchFeed, hasNativeBookings, isQuiet, nativeSessions } from "../bookings.js";
import { compact, day, eventName, money, resolveEventIds, shortId, when } from "../shared.js";

export const bookingTools = [
  {
    name: "bookings_overview",
    title: "How bookings are going",
    kind: "read",
    description: "Customer bookings per upcoming session: places open, sold and money taken (what is known depends on where the session is sold).",
    input: z.object({ days: z.number().int().min(1).max(120).optional().describe("Default 30"), search: z.string().optional().describe("Word in title, venue or city") }),
    async run(t, a) {
      const until = Date.now() + (a.days ?? 30) * 86_400_000;
      const q = a.search?.trim().toLowerCase();
      const match = (...text) => !q || text.filter(Boolean).join(" ").toLowerCase().includes(q);
      const [native, feed] = await Promise.all([nativeSessions(t.db, { until: new Date(until).toISOString() }), fetchFeed(t)]);
      const fh = mergeSessions(feed.sessions).filter((s) => s.availabilityPk && Date.parse(s.startAt) > Date.now() && Date.parse(s.startAt) <= until && match(s.title, s.venue, s.city));
      const places = await fareharborPlaces(fh);
      const own = (native ?? []).filter((s) => match(s.title, s.venue_key));
      return compact({
        our_checkout: native === null
          ? "Not switched on yet."
          : own.map((s) => ({
              session_id: shortId(s.id), session: s.title, when: when(s.start_at), booked: `${s.booked}/${s.capacity}`, orders: s.orders, new_this_week: s.new_orders || null,
              taken: money(s.taken_cents), status: s.status === "open" ? null : s.status, quiet_and_soon: isQuiet(s),
            })),
        fareharbor: places.map((s) => ({
          session: eventName(s), when: when(s.startAt), places_open: s.placesOpen, sold_out: Boolean(s.isSoldOut || s.placesOpen === 0),
          anyone_booked: s.hasBookings == null ? null : s.hasBookings ? "yes" : "nobody yet", online_booking_closed: s.isBookable === false,
        })),
        fareharbor_note: feed.ok ? "FareHarbor shows open places, not how many are booked. Exact numbers and names are in its dashboard." : "FareHarbor didn't answer just now, so its sessions are missing here.",
      });
    },
  },
  {
    name: "guest_list",
    title: "Guest list",
    kind: "read",
    description: "Who has booked one session sold through our own checkout. Names and numbers only unless contact details are asked for.",
    input: z.object({ session_id: z.string().optional().describe("From bookings_overview"), event_id: z.string().optional().describe("Or the staff event"), contact_details: z.boolean().optional() }),
    async run(t, a) {
      if (!(await hasNativeBookings(t.db))) throw new HttpError(409, "fareharbor", "Bookings are still in FareHarbor, which only shows guest lists in its own dashboard. This starts working once a session is sold through the website.");
      let where;
      let value;
      if (a.session_id) [where, value] = ["substr(s.id, 1, length(?1)) = ?1 AND length(?1) >= 10", a.session_id.trim()];
      else if (a.event_id) [where, value] = ["s.staff_event_id = ?1", (await resolveEventIds(t.db, [a.event_id]))[0]];
      else throw new HttpError(400, "which", "Give a session_id or an event_id.");
      const { results: sessions } = await t.db.prepare(`SELECT s.id, s.start_at, s.capacity, p.title FROM booking_sessions s JOIN products p ON p.id = s.product_id WHERE ${where} LIMIT 2`).bind(value).all();
      if (sessions.length !== 1) throw new HttpError(404, "not_found", "No session sold through the website matches that.");
      const { results } = await t.db
        .prepare("SELECT customer_name, customer_email, customer_phone, qty, refunded_qty, total_cents, status, waiver_signed_at, created_at FROM orders WHERE session_id = ?1 AND status IN ('paid','partially_refunded','refunded') ORDER BY customer_name")
        .bind(sessions[0].id)
        .all();
      const coming = results.filter((o) => o.status !== "refunded" && o.qty > o.refunded_qty);
      return compact({
        session: sessions[0].title, when: when(sessions[0].start_at), guests: `${coming.reduce((n, o) => n + o.qty - o.refunded_qty, 0)}/${sessions[0].capacity}`,
        list: coming.map((o) => ({
          name: o.customer_name || "No name", tickets: o.qty - o.refunded_qty, paid: money(o.total_cents), booked: day(o.created_at), some_refunded: o.refunded_qty > 0,
          ...(a.contact_details ? { email: o.customer_email, phone: o.customer_phone } : {}),
        })),
        fully_refunded_orders: results.length - coming.length || null,
      });
    },
  },
];
