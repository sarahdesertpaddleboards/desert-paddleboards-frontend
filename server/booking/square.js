/**
 * Minimal Square client (REST via fetch — no SDK, keeps the Worker light).
 *
 * Config comes from environment only (never hard-code keys):
 *   SQUARE_ENV           "sandbox" (default) | "production"
 *   SQUARE_ACCESS_TOKEN  secret — Cloudflare Pages secret, set by Nick
 *   SQUARE_LOCATION_ID   the location money is taken under
 *   SQUARE_VERSION       optional API version pin (defaults below)
 *
 * Pilot runs entirely in SANDBOX. Flip SQUARE_ENV + swap the token/location to
 * go live — no code change.
 */

const BASES = {
  sandbox: "https://connect.squareupsandbox.com",
  production: "https://connect.squareup.com",
};

// Pin an API version for reproducibility; override with SQUARE_VERSION if Square
// deprecates it. The payment/refund fields used here are stable across versions.
const DEFAULT_VERSION = "2025-01-23";

export function squareConfig(env) {
  const environment = String(env.SQUARE_ENV || "sandbox").toLowerCase();
  return {
    environment,
    base: BASES[environment] || BASES.sandbox,
    accessToken: env.SQUARE_ACCESS_TOKEN || "",
    locationId: env.SQUARE_LOCATION_ID || "",
    version: env.SQUARE_VERSION || DEFAULT_VERSION,
  };
}

/** True when the Worker has what it needs to take a payment. */
export function squareConfigured(env) {
  const c = squareConfig(env);
  return Boolean(c.accessToken && c.locationId);
}

async function squarePost(env, path, body) {
  const c = squareConfig(env);
  let res;
  try {
    res = await fetch(`${c.base}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${c.accessToken}`,
        "Square-Version": c.version,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch (err) {
    return { ok: false, status: 0, data: { _networkError: String(err) } };
  }
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/**
 * Charge a card. `sourceId` is the token from the Square Web Payments SDK on the
 * client. `idempotencyKey` (use the order id) makes a retry safe — Square returns
 * the same payment instead of double-charging.
 */
export function createPayment(env, { sourceId, amountCents, idempotencyKey, referenceId, buyerEmail, note }) {
  const c = squareConfig(env);
  return squarePost(env, "/v2/payments", {
    source_id: sourceId,
    idempotency_key: idempotencyKey,
    amount_money: { amount: amountCents, currency: "USD" },
    location_id: c.locationId,
    autocomplete: true,
    reference_id: referenceId ? String(referenceId).slice(0, 40) : undefined,
    buyer_email_address: buyerEmail || undefined,
    note: note ? String(note).slice(0, 500) : undefined,
  });
}

/** Refund all or part of a payment (used by the admin refund tool). */
export function refundPayment(env, { paymentId, amountCents, idempotencyKey, reason }) {
  return squarePost(env, "/v2/refunds", {
    idempotency_key: idempotencyKey,
    payment_id: paymentId,
    amount_money: { amount: amountCents, currency: "USD" },
    reason: reason ? String(reason).slice(0, 192) : undefined,
  });
}

/** Pull the payment object out of a /v2/payments response, if present. */
export function paymentFrom(data) {
  return data && data.payment ? data.payment : null;
}
