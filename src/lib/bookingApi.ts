/**
 * Client for the native booking engine (/booking-api/*). Same-origin fetch.
 * Pilot: paddleboard mat rentals. Degrades to [] on availability errors.
 */

export interface BookingSession {
  sessionId: string;
  productId: string;
  title: string;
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
}

export interface CheckoutRequest {
  sessionId: string;
  qty: number;
  name: string;
  email: string;
  phone?: string;
  cardToken: string;
  waiverAccepted: boolean;
}

export interface CheckoutResult {
  orderId: string;
  status: "paid";
  title: string;
  startAt: string;
  qty: number;
  amounts: {
    subtotal_cents: number;
    tax_cents: number;
    fee_cents: number;
    total_cents: number;
  };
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

/** Compute the displayed total the same way the server does (for the summary). */
export function estimateTotalCents(s: Pick<BookingSession, "priceCents" | "taxRate" | "feeRate">, qty: number) {
  const subtotal = s.priceCents * qty;
  const tax = Math.round(subtotal * s.taxRate);
  const fee = Math.round(subtotal * s.feeRate);
  return { subtotal, tax, fee, total: subtotal + tax + fee };
}

export const fmtUSD = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
