/**
 * Booking money math — the single place order totals are computed.
 *
 *   subtotal = base price (cents) * qty
 *   tax      = round(subtotal * tax_rate)         -- AZ TPT (5.6% to match FareHarbor today)
 *   fee      = round(subtotal * booking_fee_rate) -- our ~6% service/booking fee
 *   total    = subtotal + tax + fee
 *
 * Rates come off the product and are SNAPSHOTTED onto the order, so a later rate
 * change never rewrites historic orders. All values are integer cents.
 */
export function computeAmounts({ priceCents, taxRate, feeRate, qty }) {
  const q = Math.trunc(qty);
  const subtotal = Math.round(priceCents) * q;
  const tax = Math.round(subtotal * taxRate);
  const fee = Math.round(subtotal * feeRate);
  return {
    subtotal_cents: subtotal,
    tax_cents: tax,
    fee_cents: fee,
    total_cents: subtotal + tax + fee,
  };
}
