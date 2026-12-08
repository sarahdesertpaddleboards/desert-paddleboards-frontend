/**
 * Gift certificates — generate, load, reserve/release and redeem. Our own
 * stored-value balances in D1 (see migration 0007). The server is the source of
 * truth: the client may preview a gift balance, but the amount applied is always
 * re-checked and reserved here at checkout.
 *
 * A gift certificate is TENDER: it pays down the order TOTAL (after tax + fee),
 * unlike a discount which reduces the taxable subtotal.
 */

// Human-friendly, unambiguous alphabet (no O/0/I/1). Stored UPPERCASE + undashed;
// shown to people grouped as XXXX-XXXX-XXXX.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LEN = 12;

/** A fresh 12-char code (undashed, normalized). */
export function generateGiftCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LEN));
  let out = "";
  for (let i = 0; i < CODE_LEN; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

/** Normalize a typed code: uppercase, keep only alphabet chars (drops dashes/spaces). */
export function normalizeGiftCode(raw) {
  return String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 24);
}

/** Group a stored code for display: ABCD-EFGH-JKLM. */
export function formatGiftCode(code) {
  return (code || "").replace(/(.{4})(?=.)/g, "$1-");
}

/** Load a gift certificate for an org by (typed) code, or null. */
export async function loadGift(db, orgId, code) {
  const c = normalizeGiftCode(code);
  if (!c) return null;
  return db
    .prepare(
      `SELECT id, org_id, code, initial_cents, balance_cents, status
         FROM gift_certificates
        WHERE org_id = ?1 AND code = ?2`,
    )
    .bind(orgId, c)
    .first();
}

/**
 * How much a loaded gift row can put toward a given order total, with a reason
 * if it can't be used. Returns { ok, giftCents, balanceCents, code, reason }.
 */
export function evaluateGift(row, { totalCents }) {
  const fail = (reason) => ({ ok: false, giftCents: 0, reason });
  if (!row) return fail("That gift certificate code isn't valid.");
  if (row.status !== "active") return fail("That gift certificate isn't active.");
  const balance = Math.max(0, Math.round(row.balance_cents));
  if (balance <= 0) return fail("That gift certificate has no balance left.");
  const applied = Math.min(balance, Math.max(0, Math.round(totalCents)));
  if (applied <= 0) return fail("That gift certificate doesn't reduce this order.");
  return { ok: true, giftCents: applied, balanceCents: balance, code: row.code };
}

/**
 * Reserve (spend) an amount off a gift balance, race-safe: only succeeds while
 * the balance still covers it. Call BEFORE charging the card so a concurrent
 * redemption can't double-spend; if the card then fails, call releaseGift to
 * put it back. Returns true if reserved.
 */
export async function reserveGift(db, giftId, cents) {
  const res = await db
    .prepare(
      `UPDATE gift_certificates
          SET balance_cents = balance_cents - ?2,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id = ?1 AND status = 'active' AND balance_cents >= ?2`,
    )
    .bind(giftId, Math.round(cents))
    .run();
  return res.meta.changes === 1;
}

/** Put a reserved amount back (card failed after reserveGift). */
export async function releaseGift(db, giftId, cents) {
  await db
    .prepare(
      `UPDATE gift_certificates
          SET balance_cents = balance_cents + ?2,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id = ?1`,
    )
    .bind(giftId, Math.round(cents))
    .run();
}
