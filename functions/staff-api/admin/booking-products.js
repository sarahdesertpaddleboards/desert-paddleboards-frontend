/**
 * GET  /staff-api/admin/booking-products — the venue catalog Sarah picks from
 *      when she marks an event "sell tickets online" (active ticketed products).
 * POST /staff-api/admin/booking-products — create a new sellable experience.
 * Admin-only.
 */
import { requireAdmin } from "../../../server/staff/auth.js";
import { HttpError, json, newId, readJson } from "../../../server/staff/http.js";
import { readProductInput, toPublicProduct } from "../../../server/booking/products.js";

const ORG_ID = "dpb";

export async function onRequestGet(context) {
  requireAdmin(context);
  const db = context.env.STAFF_DB;
  const { results } = await db
    .prepare(
      `SELECT * FROM products
        WHERE org_id = ?1 AND kind = 'ticketed' AND status = 'active'
        ORDER BY title`,
    )
    .bind(ORG_ID)
    .all();
  return json(200, { products: (results || []).map(toPublicProduct) });
}

export async function onRequestPost(context) {
  requireAdmin(context);
  const db = context.env.STAFF_DB;
  const f = readProductInput(await readJson(context.request));

  // Keep public slugs unique within the org (append a short suffix on a clash).
  if (f.slug) {
    const dupe = await db.prepare("SELECT id FROM products WHERE org_id = ?1 AND slug = ?2").bind(ORG_ID, f.slug).first();
    if (dupe) f.slug = `${f.slug}-${newId("").slice(0, 4)}`;
  }

  const id = newId("prod");
  await db
    .prepare(
      `INSERT INTO products
         (id, org_id, title, venue_key, kind, price_cents, tax_rate, booking_fee_rate,
          capacity_default, waiver_required, fareharbor_item_id, slug, summary, image_url, city, address, listed_public, status)
       VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,'active')`,
    )
    .bind(
      id,
      ORG_ID,
      f.title,
      f.venue_key,
      f.kind,
      f.price_cents,
      f.tax_rate,
      f.booking_fee_rate,
      f.capacity_default,
      f.waiver_required,
      f.fareharbor_item_id,
      f.slug,
      f.summary,
      f.image_url,
      f.city,
      f.address,
      f.listed_public,
    )
    .run();

  const row = await db.prepare("SELECT * FROM products WHERE id = ?1").bind(id).first();
  if (!row) throw new HttpError(500, "create_failed", "Couldn't create that experience.");
  return json(201, { product: toPublicProduct(row) });
}
