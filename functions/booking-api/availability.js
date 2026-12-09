/**
 * GET /booking-api/availability[?product=prod_xxx][&fareharborItem=627535]
 *
 * Open, future native booking sessions (from D1), with remaining seats and the
 * price/tax/fee the checkout will charge. The public calendar / pilot page reads
 * this. `fareharborItem` lets a discovery page (a /locations/<slug> page keyed on
 * a FareHarbor item id) ask "is there a native product for this experience, and
 * what are its next dates?" — the native-checkout swap behind the ?native flag.
 * Degrades to an empty list on error — never throws at the visitor.
 */
import { json } from "../../server/staff/http.js";

export async function onRequestGet(context) {
  const db = context.env.STAFF_DB;
  const url = new URL(context.request.url);
  const productId = url.searchParams.get("product");
  const fareharborItem = url.searchParams.get("fareharborItem");

  const where = [
    "p.status = 'active'",
    "s.status IN ('open','soldout')",
    // Link-only sessions (listed = 0) are bookable by their share link but
    // hidden from the public calendar + venue discovery.
    "s.listed = 1",
    "datetime(s.start_at) > datetime('now')",
  ];
  const binds = [];
  if (productId) {
    where.push("s.product_id = ?" + (binds.length + 1));
    binds.push(productId);
  }
  if (fareharborItem && /^\d+$/.test(fareharborItem)) {
    where.push("p.fareharbor_item_id = ?" + (binds.length + 1));
    binds.push(Number(fareharborItem));
  }

  const sql = `
    SELECT s.id            AS sessionId,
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
           p.fareharbor_item_id AS fareharborItemId
      FROM booking_sessions s
      JOIN products p ON p.id = s.product_id
     WHERE ${where.join(" AND ")}
     ORDER BY s.start_at
     LIMIT 200`;

  const { results } = await db.prepare(sql).bind(...binds).all();

  const sessions = (results || []).map((r) => ({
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
    remaining: Math.max(0, r.capacity - r.seatsSold),
    soldOut: r.sessionStatus === "soldout" || r.seatsSold >= r.capacity,
    waiverRequired: Boolean(r.waiverRequired),
    fareharborItemId: r.fareharborItemId ?? null,
  }));

  return json(200, { sessions });
}
