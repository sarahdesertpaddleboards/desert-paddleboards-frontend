/**
 * GET /booking-api/session?id=sess_xxx
 *
 * One native booking session by id, with the product's price/tax/fee, venue and
 * remaining seats — everything the deep-linkable checkout needs to render a
 * ready-to-pay page from a single link (ad → checkout, calendar → checkout,
 * location page → checkout). The customer never re-picks date/location/product;
 * those are derived here from the session id in the URL.
 *
 * Returns 404 if the session id is unknown. A session that exists but is
 * closed/cancelled/sold out/past is still returned (with flags) so the page can
 * explain why it can't be booked rather than 404.
 */
import { json } from "../../server/staff/http.js";

export async function onRequestGet(context) {
  const db = context.env.STAFF_DB;
  const id = new URL(context.request.url).searchParams.get("id");
  if (!id) return json(400, { error: "bad_request", message: "id is required" });

  const r = await db
    .prepare(
      `SELECT s.id            AS sessionId,
              s.product_id    AS productId,
              s.start_at      AS startAt,
              s.end_at        AS endAt,
              s.capacity      AS capacity,
              s.seats_sold    AS seatsSold,
              s.status        AS sessionStatus,
              p.title            AS title,
              p.venue_key        AS venueKey,
              p.kind             AS kind,
              COALESCE(s.price_cents, p.price_cents) AS priceCents,
              p.tax_rate         AS taxRate,
              p.booking_fee_rate AS feeRate,
              p.waiver_required  AS waiverRequired,
              p.fareharbor_item_id AS fareharborItemId,
              p.status           AS productStatus
         FROM booking_sessions s
         JOIN products p ON p.id = s.product_id
        WHERE s.id = ?1`,
    )
    .bind(id)
    .first();

  if (!r) return json(404, { error: "no_session", message: "That booking link is no longer valid." });

  const remaining = Math.max(0, r.capacity - r.seatsSold);
  const past = Date.parse(r.startAt) <= Date.now();
  const soldOut = r.sessionStatus === "soldout" || remaining <= 0;
  const bookable =
    r.productStatus === "active" && r.sessionStatus === "open" && !soldOut && !past && r.priceCents != null;

  return json(200, {
    session: {
      sessionId: r.sessionId,
      productId: r.productId,
      title: r.title,
      venueKey: r.venueKey || null,
      kind: r.kind,
      startAt: r.startAt,
      endAt: r.endAt,
      priceCents: r.priceCents,
      taxRate: r.taxRate,
      feeRate: r.feeRate,
      capacity: r.capacity,
      remaining,
      soldOut,
      past,
      bookable,
      waiverRequired: Boolean(r.waiverRequired),
      fareharborItemId: r.fareharborItemId ?? null,
    },
  });
}
