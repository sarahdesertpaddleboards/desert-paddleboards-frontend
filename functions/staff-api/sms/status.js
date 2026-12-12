/**
 * POST /staff-api/sms/status — Twilio's delivery report for each text we send
 * (the StatusCallback set in server/staff/sms.js). Records whether a text
 * actually reached the phone, for the "Messages" panel on a shift.
 */
import { applyDeliveryStatus, validTwilioRequest } from "../../../server/staff/sms-inbound.js";

export async function onRequestPost(context) {
  const { env, request } = context;
  const form = await request.formData().catch(() => null);
  const params = {};
  if (form) for (const [k, v] of form.entries()) if (typeof v === "string") params[k] = v;
  const ok = await validTwilioRequest(env, request.url, params, request.headers.get("x-twilio-signature"));
  if (!ok) return new Response("forbidden", { status: 403 });
  await applyDeliveryStatus(env.STAFF_DB, params);
  return new Response(null, { status: 204 });
}
