/**
 * Discount codes — load, validate and redeem. Our own promo codes in D1 (see
 * migration 0006). The server is the source of truth: the client may preview a
 * discount, but the amount charged is always recomputed and re-validated here.
 */
import { discountCentsFor } from "./money.js";

/** Normalize a user-typed code: trim + uppercase. */
export function normalizeCode(raw) {
  return String(raw || "").trim().toUpperCase().slice(0, 64);
}

/** Load an active discount for an org by code, or null. */
export async function loadDiscount(db, orgId, code) {
  const c = normalizeCode(code);
  if (!c) return null;
  return db
    .prepare(
      `SELECT id, org_id, code, description, kind, value, product_id,
              min_subtotal_cents, starts_at, ends_at, max_redemptions, times_redeemed, status
         FROM discounts
        WHERE org_id = ?1 AND code = ?2`,
    )
    .bind(orgId, c)
    .first();
}

/**
 * Validate a loaded discount row against a product + subtotal at a moment in
 * time. Returns { ok, discountCents, kind, value, code, reason }. `reason` is a
 * short customer-facing message when ok is false.
 */
export function evaluateDiscount(row, { productId, subtotalCents, nowMs = Date.now() }) {
  const fail = (reason) => ({ ok: false, discountCents: 0, reason });
  if (!row) return fail("That code isn't valid.");
  if (row.status !== "active") return fail("That code is no longer active.");
  if (row.product_id && row.product_id !== productId) {
    return fail("That code doesn't apply to this item.");
  }
  if (row.starts_at && nowMs < Date.parse(row.starts_at)) return fail("That code isn't active yet.");
  if (row.ends_at && nowMs > Date.parse(row.ends_at)) return fail("That code has expired.");
  if (row.max_redemptions != null && row.times_redeemed >= row.max_redemptions) {
    return fail("That code has been fully redeemed.");
  }
  if (subtotalCents < (row.min_subtotal_cents || 0)) {
    return fail("Your order doesn't meet this code's minimum.");
  }
  const discountCents = discountCentsFor(row.kind, row.value, subtotalCents);
  if (discountCents <= 0) return fail("That code doesn't reduce this order.");
  return { ok: true, discountCents, kind: row.kind, value: row.value, code: row.code };
}

/**
 * Count a redemption, race-safe: only succeeds while under max_redemptions.
 * Call AFTER a successful payment. Returns true if counted.
 */
export async function redeemDiscount(db, discountId) {
  const res = await db
    .prepare(
      `UPDATE discounts
          SET times_redeemed = times_redeemed + 1,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id = ?1
          AND status = 'active'
          AND (max_redemptions IS NULL OR times_redeemed < max_redemptions)`,
    )
    .bind(discountId)
    .run();
  return res.meta.changes === 1;
}
