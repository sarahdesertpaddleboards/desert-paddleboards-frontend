/**
 * Client for the native booking engine (/booking-api/*). Same-origin fetch.
 * Pilot: paddleboard mat rentals. Degrades to [] on availability errors.
 */

export interface BookingSession {
  sessionId: string;
  productId: string;
  title: string;
  /** Venue/location label (product.venue_key); null if not set. */
  venueKey: string | null;
  kind: string;
  startAt: string;
  endAt: string | null;
  priceCents: number;
  taxRate: number;
  feeRate: number;
  capacity: number;
  remaining: number;
  soldOut: boolean;
  waiverRequired: boolean;
  /** FareHarbor item id this product mirrors — links a native session back to its
   *  /locations/<slug> page and matches it to the public calendar. Null if none. */
  fareharborItemId: number | null;
  /** Only returned by getBookingSession (single-session lookup). */
  past?: boolean;
  /** Only returned by getBookingSession: safe to show the pay form. */
  bookable?: boolean;
}

export interface CheckoutRequest {
  sessionId: string;
  qty: number;
  name: string;
  email: string;
  phone?: string;
  /** Omitted when a gift certificate covers the whole total. */
  cardToken?: string;
  waiverAccepted: boolean;
  /** Optional discount code (re-validated server-side). */
  code?: string;
  /** Optional gift certificate code (re-validated server-side). */
  giftCode?: string;
}

export interface AppliedDiscount {
  code: string;
  kind: "percent" | "fixed";
  value: number;
  /** What it takes off for the quantity it was validated at (preview only). */
  discountCents: number;
}

export interface AppliedGift {
  /** Display form (dashed). */
  code: string;
  /** Remaining balance on the certificate (server-authoritative). */
  balanceCents: number;
}

export interface CheckoutResult {
  orderId: string;
  status: "paid";
  title: string;
  startAt: string;
  qty: number;
  amounts: {
    subtotal_cents: number;
    discount_cents: number;
    tax_cents: number;
    fee_cents: number;
    total_cents: number;
    gift_cents: number;
  };
  /** What actually went on the card (total − gift). */
  amountChargedCents: number;
  paymentId: string | null;
  receiptUrl: string | null;
}

export interface GiftPurchaseRequest {
  amountCents: number;
  buyerName: string;
  buyerEmail: string;
  recipientName?: string;
  recipientEmail?: string;
  message?: string;
  cardToken: string;
}

export interface GiftPurchaseResult {
  orderId: string;
  status: "paid";
  /** Display form (dashed) of the new certificate code. */
  code: string;
  balanceCents: number;
  recipientEmail: string | null;
  paymentId: string;
  receiptUrl: string | null;
}

export async function getBookingAvailability(productId?: string): Promise<BookingSession[]> {
  try {
    const qs = productId ? `?product=${encodeURIComponent(productId)}` : "";
    const res = await fetch(`/booking-api/availability${qs}`, {
      headers: { accept: "application/json" },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.sessions) ? (data.sessions as BookingSession[]) : [];
  } catch {
    return [];
  }
}

/**
 * ALL open, future native sessions. Powers the ?native= calendar splice on the
 * homepage: native dates are matched to experiences by fareharborItemId and
 * shown with direct in-site checkout. Degrades to [].
 */
export async function getAllNativeAvailability(): Promise<BookingSession[]> {
  try {
    const res = await fetch(`/booking-api/availability`, {
      headers: { accept: "application/json" },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.sessions) ? (data.sessions as BookingSession[]) : [];
  } catch {
    return [];
  }
}

/**
 * Native sessions for a FareHarbor experience, by its item id. Powers the
 * ?native= swap on /locations/<slug>: if this returns dates, the page can offer
 * direct native checkout instead of the FareHarbor lightframe. Degrades to [].
 */
export async function getNativeAvailabilityByItem(itemId: number): Promise<BookingSession[]> {
  try {
    const res = await fetch(`/booking-api/availability?fareharborItem=${encodeURIComponent(itemId)}`, {
      headers: { accept: "application/json" },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.sessions) ? (data.sessions as BookingSession[]) : [];
  } catch {
    return [];
  }
}

/**
 * Fetch ONE session by id for the deep-linkable checkout. Returns null if the
 * link is unknown/invalid. A session that exists but can't be booked (sold out,
 * past, closed) still comes back, with `bookable: false` and `soldOut`/`past`
 * set, so the page can explain why.
 */
export async function getBookingSession(sessionId: string): Promise<BookingSession | null> {
  try {
    const res = await fetch(`/booking-api/session?id=${encodeURIComponent(sessionId)}`, {
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return (data?.session as BookingSession) ?? null;
  } catch {
    return null;
  }
}

/**
 * Validate a discount code for a session + quantity. Returns the discount to
 * preview, or a friendly message. Never throws (bad code is a normal result).
 */
export async function validateDiscount(
  sessionId: string,
  code: string,
  qty: number,
): Promise<{ ok: true; discount: AppliedDiscount } | { ok: false; message: string }> {
  try {
    const qs = new URLSearchParams({ code, session: sessionId, qty: String(qty) });
    const res = await fetch(`/booking-api/discount?${qs.toString()}`, {
      headers: { accept: "application/json" },
    });
    const data = await res.json().catch(() => ({}));
    if (data?.ok) {
      return {
        ok: true,
        discount: {
          code: data.code,
          kind: data.kind,
          value: data.value,
          discountCents: data.discountCents,
        },
      };
    }
    return { ok: false, message: data?.message || "That code isn't valid." };
  } catch {
    return { ok: false, message: "Couldn't check that code. Please try again." };
  }
}

/**
 * Validate a gift certificate for a session + quantity (+ any discount already
 * applied, since a gift pays down the discounted total). Returns the balance and
 * how much it would apply. Never throws (a bad code is a normal result).
 */
export async function validateGift(
  sessionId: string,
  code: string,
  qty: number,
  discountCode?: string,
): Promise<
  | { ok: true; code: string; balanceCents: number; giftCents: number; amountDueCents: number }
  | { ok: false; message: string }
> {
  try {
    const params: Record<string, string> = { code, session: sessionId, qty: String(qty) };
    if (discountCode) params.discount = discountCode;
    const qs = new URLSearchParams(params);
    const res = await fetch(`/booking-api/gift?${qs.toString()}`, { headers: { accept: "application/json" } });
    const data = await res.json().catch(() => ({}));
    if (data?.ok) {
      return {
        ok: true,
        code: data.code,
        balanceCents: data.balanceCents,
        giftCents: data.giftCents,
        amountDueCents: data.amountDueCents,
      };
    }
    return { ok: false, message: data?.message || "That gift certificate isn't valid." };
  } catch {
    return { ok: false, message: "Couldn't check that gift certificate. Please try again." };
  }
}

/** Buy a gift certificate. Throws an Error with a friendly message on failure. */
export async function postGiftPurchase(payload: GiftPurchaseRequest): Promise<GiftPurchaseResult> {
  const res = await fetch(`/booking-api/gift-purchase`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || "Something went wrong buying your gift certificate.");
  }
  return data as GiftPurchaseResult;
}

/** Throws an Error with a user-friendly message if the booking fails. */
export async function postBookingCheckout(payload: CheckoutRequest): Promise<CheckoutResult> {
  const res = await fetch(`/booking-api/checkout`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || "Something went wrong taking your booking.");
  }
  return data as CheckoutResult;
}

/** Discount in cents for a code (percent/fixed) off a subtotal — preview mirror
 *  of the server rule; the server value is authoritative at checkout. */
export function discountCentsFor(kind: "percent" | "fixed", value: number, subtotalCents: number): number {
  let d = 0;
  if (kind === "percent") d = Math.round((subtotalCents * value) / 100);
  else if (kind === "fixed") d = Math.round(value);
  return Math.min(Math.max(0, d), subtotalCents);
}

/** Compute the displayed total the same way the server does (for the summary). */
export function estimateTotalCents(
  s: Pick<BookingSession, "priceCents" | "taxRate" | "feeRate">,
  qty: number,
  discountCents = 0,
) {
  const subtotal = s.priceCents * qty;
  const discount = Math.min(Math.max(0, Math.round(discountCents)), subtotal);
  const taxable = subtotal - discount;
  const tax = Math.round(taxable * s.taxRate);
  const fee = Math.round(taxable * s.feeRate);
  return { subtotal, discount, tax, fee, total: taxable + tax + fee };
}

export const fmtUSD = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
