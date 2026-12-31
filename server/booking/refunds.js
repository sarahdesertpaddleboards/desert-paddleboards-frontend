/**
 * Refund/credit math for an order that may have been paid part card, part gift
 * certificate. Pure — the admin refund endpoint does the money movement.
 *
 * Card money goes back to the card; the gift share goes back onto the gift
 * certificate it came from, in step with the tickets refunded.
 */

/** Gift-certificate share of the first `refundedQty` tickets of an order. */
export function giftShareCents({ giftCents, qty, refundedQty }) {
  if (!giftCents || !(qty > 0)) return 0;
  const n = Math.min(Math.max(0, refundedQty || 0), qty);
  return Math.round((giftCents * n) / qty);
}

/** Gift money to put back when refunded tickets go from `fromQty` to `toQty`. */
export function giftToReturnCents({ giftCents, qty, fromQty, toQty }) {
  return Math.max(
    0,
    giftShareCents({ giftCents, qty, refundedQty: toQty }) - giftShareCents({ giftCents, qty, refundedQty: fromQty }),
  );
}

/** What's left to give as credit: the order total less everything already returned. */
export function creditableCents({ totalCents, refundedCents, giftCents, qty, refundedQty }) {
  return Math.max(0, totalCents - (refundedCents || 0) - giftShareCents({ giftCents, qty, refundedQty }));
}
