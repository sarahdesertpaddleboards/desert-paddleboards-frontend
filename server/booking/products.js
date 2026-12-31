/**
 * Products = the sellable catalog (classes / experiences / rentals) for the
 * native booking engine. Read + create helpers, mirroring server/staff/venues.js.
 * Money is stored in integer cents; rates are fractions (0.056 = 5.6%).
 */
import { HttpError, cleanText } from "../staff/http.js";

export const PRODUCT_KINDS = ["ticketed", "b2b_event", "rental", "retail", "gift"];

/** URL-safe slug from a title (or a slug the admin typed). */
export function slugify(s) {
  return String(s ?? "")
    .toLowerCase()
    .trim()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Shape a products row for the API (camelCase; booleans from 0/1). */
export function toPublicProduct(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    venueKey: row.venue_key,
    kind: row.kind,
    priceCents: row.price_cents,
    taxRate: row.tax_rate,
    feeRate: row.booking_fee_rate,
    capacityDefault: row.capacity_default,
    fareharborItemId: row.fareharbor_item_id,
    city: row.city ?? null,
    address: row.address ?? null,
    slug: row.slug ?? null,
    summary: row.summary ?? null,
    imageUrl: row.image_url ?? null,
    listedPublic: row.listed_public === 1,
    status: row.status,
  };
}

/**
 * Validate a create-product body into snake_case DB columns. Price comes in as
 * `priceCents` (preferred) or `priceDollars`. Throws HttpError on bad input.
 */
export function readProductInput(body) {
  const title = cleanText(body.title, 120);
  if (!title) throw new HttpError(400, "title_required", "Give the experience a name.");

  const kind = PRODUCT_KINDS.includes(body.kind) ? body.kind : "ticketed";

  const priceCents = toCents(body.priceCents, body.priceDollars);
  if (priceCents == null || priceCents < 0) throw new HttpError(400, "price_required", "Set a ticket price (0 or more).");

  let capacityDefault = null;
  if (body.capacityDefault != null && body.capacityDefault !== "") {
    const n = Math.round(Number(body.capacityDefault));
    if (!Number.isFinite(n) || n < 1 || n > 500) throw new HttpError(400, "bad_capacity", "Seats should be a number between 1 and 500.");
    capacityDefault = n;
  }

  let fareharborItemId = null;
  if (body.fareharborItemId != null && body.fareharborItemId !== "") {
    const n = Math.round(Number(body.fareharborItemId));
    if (!Number.isFinite(n) || n < 0) throw new HttpError(400, "bad_item", "FareHarbor item id should be a number.");
    fareharborItemId = n;
  }

  const listedPublic = body.listedPublic === true ? 1 : 0;
  let slug = cleanText(body.slug, 80);
  slug = slug ? slugify(slug) : listedPublic ? slugify(title) : null;

  return {
    title,
    kind,
    price_cents: priceCents,
    tax_rate: rate(body.taxRate, 0.056),
    booking_fee_rate: rate(body.feeRate, 0.06),
    capacity_default: capacityDefault,
    waiver_required: body.waiverRequired === false ? 0 : 1,
    fareharbor_item_id: fareharborItemId,
    venue_key: cleanText(body.venueKey, 120) || null,
    city: cleanText(body.city, 80) || null,
    address: cleanText(body.address, 200) || null,
    summary: cleanText(body.summary, 600) || null,
    image_url: cleanText(body.imageUrl, 400) || null,
    slug,
    listed_public: listedPublic,
  };
}

function toCents(cents, dollars) {
  if (cents != null && cents !== "") {
    const n = Math.round(Number(cents));
    return Number.isFinite(n) ? n : null;
  }
  if (dollars != null && dollars !== "") {
    const n = Number(String(dollars).replace(/[$,\s]/g, ""));
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  }
  return null;
}

function rate(v, def) {
  if (v == null || v === "") return def;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 1 ? n : def;
}
