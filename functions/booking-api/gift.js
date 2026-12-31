/**
 * GET /booking-api/gift?code=XXXX&session=sess_xxx&qty=1[&discount=CODE]
 *
 * Preview how much a gift certificate would put toward a specific booking. The
 * gift is tender: it applies to the order TOTAL (after any discount + tax + our
 * fee), so we recompute that total here for authority. This is a PREVIEW — the
 * amount actually applied is re-checked and reserved server-side at checkout.
 *
 * 200 { ok:true, code, balanceCents, giftCents, amounts, amountDueCents }
 * 200 { ok:false, message }
 */
import { json } from "../../server/staff/http.js";
import { computeAmounts } from "../../server/booking/money.js";
import { loadDiscount, evaluateDiscount } from "../../server/booking/discounts.js";
import { loadGift, evaluateGift, formatGiftCode } from "../../server/booking/gift.js";

export async function onRequestGet(context) {
  const db = context.env.STAFF_DB;
  const url = new URL(context.request.url);
  const code = url.searchParams.get("code") || "";
  const sessionId = url.searchParams.get("session") || "";
  const discountCode = url.searchParams.get("discount") || "";
  let qty = Math.trunc(Number(url.searchParams.get("qty"))) || 1;
  if (qty < 1) qty = 1;

  if (!code || !sessionId) {
    return json(400, { ok: false, message: "code and session are required" });
  }

  const row = await db
    .prepare(
      `SELECT s.org_id, p.id AS product_id, COALESCE(s.price_cents, p.price_cents) AS price_cents, p.tax_rate, p.booking_fee_rate
         FROM booking_sessions s
         JOIN products p ON p.id = s.product_id
        WHERE s.id = ?1`,
    )
    .bind(sessionId)
    .first();

  if (!row || row.price_cents == null) {
    return json(200, { ok: false, message: "That booking link isn't valid." });
  }

  // Factor in a discount, if one was previewed alongside, so the gift applies to
  // the real total the customer would owe.
  let discountCents = 0;
  if (discountCode) {
    const subtotalCents = Math.round(row.price_cents) * qty;
    const d = await loadDiscount(db, row.org_id, discountCode);
    const verdict = evaluateDiscount(d, { productId: row.product_id, subtotalCents });
    if (verdict.ok) discountCents = verdict.discountCents;
  }

  const amounts = computeAmounts({
    priceCents: row.price_cents,
    taxRate: row.tax_rate,
    feeRate: row.booking_fee_rate,
    qty,
    discountCents,
  });

  const gift = await loadGift(db, row.org_id, code);
  const verdict = evaluateGift(gift, { totalCents: amounts.total_cents });
  if (!verdict.ok) {
    return json(200, { ok: false, message: verdict.reason });
  }

  return json(200, {
    ok: true,
    code: formatGiftCode(verdict.code),
    balanceCents: verdict.balanceCents,
    giftCents: verdict.giftCents,
    amounts,
    amountDueCents: amounts.total_cents - verdict.giftCents,
  });
}
