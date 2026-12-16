/**
 * GET /booking-api/public-venues
 *
 * The native products that are marked "list on the website" (listed_public = 1)
 * with a slug — i.e. venues/experiences that should get their own Google-indexed
 * /locations/<slug> page. Each comes with its next few open, listed, future
 * sessions so the build can bake real dates into the static HTML.
 *
 * PUBLIC (no login) — it only ever exposes products the admin explicitly chose
 * to publish. Read at BUILD time by scripts/generate-native-venues.mjs from the
 * live deployment (whose STAFF_DB binding picks prod vs preview), so a venue
 * published in the staff tool appears on the site on the next rebuild. Degrades
 * are the caller's job: this just returns what's there (or an empty list).
 */
import { json } from "../../server/staff/http.js";

const ORG_ID = "dpb";

export async function onRequestGet(context) {
  const db = context.env.STAFF_DB;

  const { results: products } = await db
    .prepare(
      `SELECT id, title, venue_key, kind, price_cents, slug, summary, image_url,
              city, address, fareharbor_item_id
         FROM products
        WHERE org_id = ?1 AND status = 'active' AND listed_public = 1 AND slug IS NOT NULL
        ORDER BY title`,
    )
    .bind(ORG_ID)
    .all();

  const { results: sessions } = await db
    .prepare(
      `SELECT s.id          AS sessionId,
              s.product_id  AS productId,
              s.start_at    AS startAt,
              s.end_at      AS endAt,
              s.capacity    AS capacity,
              s.seats_sold  AS seatsSold,
              s.status      AS status,
              COALESCE(s.price_cents, p.price_cents) AS priceCents
         FROM booking_sessions s
         JOIN products p ON p.id = s.product_id
        WHERE p.org_id = ?1 AND p.status = 'active' AND p.listed_public = 1
          AND s.listed = 1 AND s.status IN ('open','soldout')
          AND datetime(s.start_at) > datetime('now')
        ORDER BY s.start_at
        LIMIT 400`,
    )
    .bind(ORG_ID)
    .all();

  const byProduct = new Map();
  for (const r of sessions || []) {
    const arr = byProduct.get(r.productId) ?? [];
    if (arr.length < 8) {
      arr.push({
        sessionId: r.sessionId,
        startAt: r.startAt,
        endAt: r.endAt || null,
        priceCents: r.priceCents,
        soldOut: r.status === "soldout" || r.seatsSold >= r.capacity,
      });
    }
    byProduct.set(r.productId, arr);
  }

  const venues = (products || []).map((p) => ({
    productId: p.id,
    title: p.title,
    venueKey: p.venue_key || null,
    kind: p.kind,
    priceCents: p.price_cents,
    slug: p.slug,
    summary: p.summary || null,
    imageUrl: p.image_url || null,
    city: p.city || null,
    address: p.address || null,
    fareharborItemId: p.fareharbor_item_id ?? null,
    sessions: byProduct.get(p.id) ?? [],
  }));

  return json(200, { venues });
}
