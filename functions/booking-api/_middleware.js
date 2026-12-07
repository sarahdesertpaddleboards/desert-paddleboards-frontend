/**
 * /booking-api/* middleware. Public (no login — these are customer checkout
 * endpoints), but shares the staff DB and the same JSON error handling.
 * Responses are never cached.
 */
import { errorResponse, json } from "../../server/staff/http.js";

export async function onRequest(context) {
  const { env } = context;
  if (!env.STAFF_DB) {
    return json(503, { error: "not_configured", message: "STAFF_DB binding missing" });
  }
  try {
    const res = await context.next();
    const headers = new Headers(res.headers);
    headers.set("cache-control", "no-store");
    return new Response(res.body, { status: res.status, headers });
  } catch (err) {
    return errorResponse(err);
  }
}
