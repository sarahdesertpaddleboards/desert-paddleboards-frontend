/**
 * Booking money math — the single place order totals are computed.
 *
 *   subtotal = base price (cents) * qty
 *   discount = promo code (percent of, or fixed off, the subtotal) — capped at subtotal
 *   taxable  = subtotal - discount
 *   tax      = round(taxable * tax_rate)         -- AZ TPT (5.6% to match FareHarbor today)
 *   fee      = round(taxable * booking_fee_rate) -- our ~6% service/booking fee
 *   total    = taxable + tax + fee
 *
 * Rates come off the product and are SNAPSHOTTED onto the order, so a later rate
 * change never rewrites historic orders. All values are integer cents.
 */
export function computeAmounts({ priceCents, taxRate, feeRate, qty, discountCents = 0 }) {
  const q = Math.trunc(qty);
  const subtotal = Math.round(priceCents) * q;
  const discount = Math.min(Math.max(0, Math.round(discountCents)), subtotal);
  const taxable = subtotal - discount;
  const tax = Math.round(taxable * taxRate);
  const fee = Math.round(taxable * feeRate);
  return {
    subtotal_cents: subtotal,
    discount_cents: discount,
    tax_cents: tax,
    fee_cents: fee,
    total_cents: taxable + tax + fee,
  };
}

/**
 * The discount in cents a code takes off a given subtotal. Pure; the single
 * place the percent/fixed rule lives (mirrored on the client for preview only —
 * the server value here is authoritative at checkout).
 */
export function discountCentsFor(kind, value, subtotalCents) {
  const v = Math.round(Number(value) || 0);
  let d = 0;
  if (kind === "percent") d = Math.round((subtotalCents * v) / 100);
  else if (kind === "fixed") d = v;
  return Math.min(Math.max(0, d), subtotalCents);
}
