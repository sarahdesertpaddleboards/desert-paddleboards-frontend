/**
 * GET /staff-api/admin/booking-products — the venue catalog Sarah picks from
 * when she marks a shift "sell tickets online". Active ticketed products only
 * (the native booking engine's sellable experiences). Admin-only.
 */
import { requireAdmin } from "../../../server/staff/auth.js";
import { json } from "../../../server/staff/http.js";

const ORG_ID = "dpb";

export async function onRequestGet(context) {
  requireAdmin(context);
  const db = context.env.STAFF_DB;
  const { results } = await db
    .prepare(
      `SELECT id,
              title,
              venue_key          AS venueKey,
              price_cents        AS priceCents,
              tax_rate           AS taxRate,
              booking_fee_rate   AS feeRate,
              capacity_default   AS capacityDefault,
              fareharbor_item_id AS fareharborItemId
         FROM products
        WHERE org_id = ?1 AND kind = 'ticketed' AND status = 'active'
        ORDER BY title`,
    )
    .bind(ORG_ID)
    .all();
  return json(200, { products: results || [] });
}
