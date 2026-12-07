/**
 * POST /booking-api/webhook — Square webhook (backstop / reconciliation).
 *
 * We charge synchronously in checkout.js, so this is a safety net: if a
 * payment.updated → COMPLETED arrives for an order we somehow left unpaid, mark
 * it paid (idempotently). Verifies Square's HMAC-SHA256 signature.
 *
 * Secret: SQUARE_WEBHOOK_SIGNATURE_KEY (Cloudflare secret). The signed string is
 * the exact notification URL configured in Square + the raw request body.
 */
import { json } from "../../server/staff/http.js";

export async function onRequestPost(context) {
  const { env, request } = context;
  const signatureKey = env.SQUARE_WEBHOOK_SIGNATURE_KEY;
  const raw = await request.text();

  if (!signatureKey) {
    // Not configured yet — accept without acting so Square's test ping succeeds.
    return json(200, { skipped: "unconfigured" });
  }

  const provided = request.headers.get("x-square-hmacsha256-signature") || "";
  const notificationUrl = env.SQUARE_WEBHOOK_URL || new URL(request.url).toString();
  const expected = await hmacBase64(signatureKey, notificationUrl + raw);
  if (provided !== expected) {
    return json(401, { error: "bad_signature" });
  }

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return json(400, { error: "bad_json" });
  }

  const payment = event?.data?.object?.payment;
  if (event?.type === "payment.updated" && payment?.status === "COMPLETED") {
    const ref = payment.reference_id; // we set this = order id
    if (ref) {
      await context.env.STAFF_DB
        .prepare(
          `UPDATE orders
              SET status='paid', hold_expires_at=NULL, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id=?1 AND status IN ('pending')`,
        )
        .bind(ref)
        .run();
    }
  }

  return json(200, { ok: true });
}

async function hmacBase64(keyStr, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(keyStr),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  let bin = "";
  for (const b of new Uint8Array(sig)) bin += String.fromCharCode(b);
  return btoa(bin);
}
