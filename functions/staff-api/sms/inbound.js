/**
 * POST /staff-api/sms/inbound — Twilio's "A message comes in" webhook for the
 * staff text number (+1 888 839 3550). Set it in Twilio: Phone Numbers →
 * (888) 839-3550 → Messaging → A message comes in → Webhook, HTTP POST,
 * https://desertpaddleboards.com/staff-api/sms/inbound
 *
 * Replies are emailed to Sarah (server/staff/sms-inbound.js). We answer with
 * an empty TwiML response, so the sender gets no automatic reply.
 */
import { handleInboundSms, validTwilioRequest } from "../../../server/staff/sms-inbound.js";

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response></Response>';

export async function onRequestPost(context) {
  const { env, request } = context;
  const form = await request.formData().catch(() => null);
  const params = {};
  if (form) for (const [k, v] of form.entries()) if (typeof v === "string") params[k] = v;
  const ok = await validTwilioRequest(env, request.url, params, request.headers.get("x-twilio-signature"));
  if (!ok) return new Response("forbidden", { status: 403 });
  context.waitUntil(handleInboundSms(env, env.STAFF_DB, params));
  return new Response(EMPTY_TWIML, { status: 200, headers: { "content-type": "text/xml" } });
}
