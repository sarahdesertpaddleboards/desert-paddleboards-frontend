/**
 * /staff-api/* middleware: resolve the logged-in staff member from the session
 * cookie onto context.data.staff, and turn thrown HttpErrors into JSON.
 */
import { getSessionStaff } from "../../server/staff/auth.js";
import { errorResponse, json } from "../../server/staff/http.js";

// The tool moved to desertpaddleboards.com/staff on 23 Nov 2026. A tab opened on
// the old preview address before then kept working against the old database
// (Sarah confirmed someone there on 29 Nov), so its API now refuses everything.
const OLD_HOST = "staff.desert-paddleboards.pages.dev";

export async function onRequest(context) {
  const { env, request } = context;
  if (new URL(request.url).hostname === OLD_HOST) {
    return json(410, {
      error: "moved",
      message: "The staff tool has moved. Please open desertpaddleboards.com/staff (close this tab).",
    });
  }
  if (!env.STAFF_DB)return json(503, { error: "not_configured", message: "STAFF_DB binding missing" });
  try {
    context.data.staff = await getSessionStaff(env.STAFF_DB, request);
    const res = await context.next();
    // Never let a CDN or browser cache API responses.
    const headers = new Headers(res.headers);
    headers.set("cache-control", "no-store");
    return new Response(res.body, { status: res.status, headers });
  } catch (err) {
    return errorResponse(err);
  }
}
