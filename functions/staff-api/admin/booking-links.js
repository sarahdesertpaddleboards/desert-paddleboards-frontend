/**
 * GET /staff-api/admin/booking-links
 *
 * Everything the admin "Booking links" tool needs in one call:
 *   - upcoming native booking sessions (what a link can point at), and
 *   - the org's active discount codes (what can be baked into a link).
 *
 * The page turns a chosen session (+ optional code) into a ready-to-share
 * /checkout?s=<session>[&code=<CODE>] link. Admins only — discount codes are
 * private, so this never goes through the public /booking-api.
 *
 * Single-tenant for now (the staff tool serves DPB); scoped to the DPB org so
 * it stays correct when more orgs sell through us.
 */
import { requireAdmin } from "../../../server/staff/auth.js";
import { json } from "../../../server/staff/http.js";
import { formatGiftCode } from "../../../server/booking/gift.js";

const ORG_ID = "dpb";

export async function onRequestGet(context) {
  requireAdmin(context);
  const db = context.env.STAFF_DB;

  const [sessionsRes, discountsRes, giftsRes] = await Promise.all([
    db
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
                p.booking_fee_rate AS feeRate
           FROM booking_sessions s
           JOIN products p ON p.id = s.product_id
          WHERE s.org_id = ?1
            AND p.status = 'active'
            AND s.status IN ('open','soldout')
            AND datetime(s.start_at) > datetime('now')
          ORDER BY s.start_at
          LIMIT 300`,
      )
      .bind(ORG_ID)
      .all(),
    db
      .prepare(
        `SELECT id, code, description, kind, value, product_id AS productId,
                min_subtotal_cents AS minSubtotalCents, starts_at AS startsAt,
                ends_at AS endsAt, max_redemptions AS maxRedemptions,
                times_redeemed AS timesRedeemed
           FROM discounts
          WHERE org_id = ?1 AND status = 'active'
          ORDER BY code`,
      )
      .bind(ORG_ID)
      .all(),
    db
      .prepare(
        `SELECT id, code, initial_cents AS initialCents, balance_cents AS balanceCents,
                status, purchaser_name AS purchaserName, recipient_name AS recipientName,
                created_at AS createdAt
           FROM gift_certificates
          WHERE org_id = ?1
          ORDER BY created_at DESC
          LIMIT 200`,
      )
      .bind(ORG_ID)
      .all(),
  ]);

  const nowMs = Date.now();

  const sessions = (sessionsRes.results || []).map((r) => ({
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
  }));

  const discounts = (discountsRes.results || []).map((r) => {
    const startOk = !r.startsAt || Date.parse(r.startsAt) <= nowMs;
    const endOk = !r.endsAt || Date.parse(r.endsAt) > nowMs;
    const capOk = r.maxRedemptions == null || r.timesRedeemed < r.maxRedemptions;
    return {
      id: r.id,
      code: r.code,
      description: r.description || null,
      kind: r.kind, // 'percent' | 'fixed'
      value: r.value,
      productId: r.productId || null, // null = any product in the org
      minSubtotalCents: r.minSubtotalCents || 0,
      maxRedemptions: r.maxRedemptions,
      timesRedeemed: r.timesRedeemed,
      // Live-usable right now? (checkout re-validates; this is just a heads-up.)
      live: Boolean(startOk && endOk && capOk),
    };
  });

  const giftCertificates = (giftsRes.results || []).map((r) => ({
    id: r.id,
    code: formatGiftCode(r.code),
    initialCents: r.initialCents,
    balanceCents: r.balanceCents,
    status: r.status,
    purchaserName: r.purchaserName || null,
    recipientName: r.recipientName || null,
    createdAt: r.createdAt,
  }));

  return json(200, { sessions, discounts, giftCertificates });
}
