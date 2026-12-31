/**
 * GET /booking-api/discount?code=XXX&session=sess_xxx&qty=1
 *
 * Validate a discount code for a specific session + quantity and return what it
 * would take off, so the checkout can show the discounted total before paying.
 * This is a PREVIEW: the charge is re-validated and recomputed server-side at
 * checkout, so a code that lapses between here and payment is caught there too.
 *
 * 200 { ok:true, code, kind, value, discountCents, amounts }
 * 200 { ok:false, message }   (invalid/expired/not-applicable — not an HTTP error)
 */
import { json } from "../../server/staff/http.js";
import { computeAmounts } from "../../server/booking/money.js";
import { loadDiscount, evaluateDiscount } from "../../server/booking/discounts.js";

export async function onRequestGet(context) {
  const db = context.env.STAFF_DB;
  const url = new URL(context.request.url);
  const code = url.searchParams.get("code") || "";
  const sessionId = url.searchParams.get("session") || "";
  let qty = Math.trunc(Number(url.searchParams.get("qty"))) || 1;
  if (qty < 1) qty = 1;

  if (!code || !sessionId) {
    return json(400, { ok: false, message: "code and session are required" });
  }

  const row = await db
    .prepare(
      `SELECT s.org_id, s.status AS session_status, s.start_at,
              p.id AS product_id, COALESCE(s.price_cents, p.price_cents) AS price_cents, p.tax_rate, p.booking_fee_rate, p.status AS product_status
         FROM booking_sessions s
         JOIN products p ON p.id = s.product_id
        WHERE s.id = ?1`,
    )
    .bind(sessionId)
    .first();

  if (!row || row.price_cents == null) {
    return json(200, { ok: false, message: "That booking link isn't valid." });
  }

  const subtotalCents = Math.round(row.price_cents) * qty;
  const discount = await loadDiscount(db, row.org_id, code);
  const verdict = evaluateDiscount(discount, { productId: row.product_id, subtotalCents });

  if (!verdict.ok) {
    return json(200, { ok: false, message: verdict.reason });
  }

  const amounts = computeAmounts({
    priceCents: row.price_cents,
    taxRate: row.tax_rate,
    feeRate: row.booking_fee_rate,
    qty,
    discountCents: verdict.discountCents,
  });

  return json(200, {
    ok: true,
    code: verdict.code,
    kind: verdict.kind,
    value: verdict.value,
    discountCents: verdict.discountCents,
    amounts,
  });
}
