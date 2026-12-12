/**
 * Texts staff send BACK to the toll-free number. Twilio POSTs each one to
 * /staff-api/sms/inbound; we check it really came from Twilio, then email it
 * to Sarah (reply-to = the staff member, so she can answer by email).
 *
 * STOP / START keywords: Twilio itself blocks or unblocks the number. We
 * mirror that onto staff.sms_opt_in so the profile tick-box tells the truth.
 */
import { escapeHtml, sendEmail } from "./email.js";
import { newId, nowIso } from "./http.js";
import { toE164 } from "./phone.js";

export const STOP_WORDS = new Set(["STOP", "STOPALL", "UNSUBSCRIBE", "CANCEL", "END", "QUIT", "OPTOUT", "REVOKE"]);
export const START_WORDS = new Set(["START", "UNSTOP", "YES", "SUBSCRIBE"]);

/** "Stop." / " stop " → "STOP"; anything longer than one word → "" (a normal message). */
export function keywordOf(body) {
  const w = String(body ?? "").trim().replace(/[.!]+$/, "").toUpperCase();
  return /^[A-Z]+$/.test(w) ? w : "";
}

/**
 * Twilio's request signature: base64(HMAC-SHA1(authToken, url + each param
 * name+value, sorted by name)). https://www.twilio.com/docs/usage/webhooks/webhooks-security
 */
export async function twilioSignature(authToken, url, params) {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(authToken), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

function sameString(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function validTwilioRequest(env, url, params, signature) {
  if (!env.TWILIO_AUTH_TOKEN || !signature) return false;
  if (params.AccountSid !== env.TWILIO_ACCOUNT_SID) return false;
  return sameString(await twilioSignature(env.TWILIO_AUTH_TOKEN, url, params), signature);
}

async function findStaffByPhone(db, phone) {
  const { results } = await db.prepare("SELECT * FROM staff WHERE phone IS NOT NULL").all();
  return results.find((s) => toE164(s.phone) === phone) ?? null;
}

export function forwardEmail({ staff, from, body, media, keyword }) {
  const who = staff ? `${staff.name}${staff.email ? ` (${staff.email})` : ""}` : `Unknown number ${from}`;
  const short = staff ? staff.name : from;
  let subject = `Text from ${short}`;
  let lead = `${escapeHtml(who)} replied to a staff text:`;
  if (STOP_WORDS.has(keyword)) {
    subject = `${short} turned off staff texts`;
    lead = `${escapeHtml(who)} replied <strong>${escapeHtml(keyword)}</strong>, so they won't get any more texts (they'll still get emails). They can turn texts back on by replying START or ticking the box on their profile.`;
  } else if (START_WORDS.has(keyword)) {
    subject = `${short} turned staff texts back on`;
    lead = `${escapeHtml(who)} replied <strong>${escapeHtml(keyword)}</strong>, so they'll get shift texts again.`;
  }
  const mediaHtml = media.length
    ? `<p>Attached: ${media.map((m, i) => `<a href="${escapeHtml(m)}">photo ${i + 1}</a>`).join(", ")}</p>`
    : "";
  const reply = staff?.email
    ? "Reply to this email to answer them by email, or text them from your phone."
    : "Text them back from your phone.";
  const html = `<!doctype html><html><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1f2937;max-width:560px;margin:0 auto;padding:24px 16px;">
    <p style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#3e7c84;font-weight:700;">Desert Paddleboards · Staff text</p>
    <p>${lead}</p>
    ${body ? `<blockquote style="margin:16px 0;padding:12px 14px;background:#f4f6f7;border-radius:10px;font-size:17px;white-space:pre-wrap;">${escapeHtml(body)}</blockquote>` : ""}
    ${mediaHtml}
    <p style="font-size:13px;color:#6b7280;">From ${escapeHtml(from)} to the staff text number. ${reply}</p>
  </body></html>`;
  const text = `${lead.replace(/<[^>]+>/g, "")}\n\n${body}\n${media.length ? `\nAttached: ${media.join(" ")}\n` : ""}\nFrom ${from}. ${reply}`;
  return { subject, html, text };
}

/** Handle one verified inbound text. Never throws. */
export async function handleInboundSms(env, db, params) {
  const from = toE164(params.From) || String(params.From ?? "");
  const body = String(params.Body ?? "").slice(0, 1600);
  const media = Array.from({ length: Math.min(Number(params.NumMedia) || 0, 10) }, (_, i) => params[`MediaUrl${i}`]).filter(Boolean);
  const keyword = keywordOf(body);
  let staff = null;
  try {
    staff = await findStaffByPhone(db, from);
    const now = nowIso();
    if (staff && STOP_WORDS.has(keyword)) {
      await db.prepare("UPDATE staff SET sms_opt_in = 0, sms_opted_out_at = ?1, updated_at = ?1 WHERE id = ?2").bind(now, staff.id).run();
    } else if (staff && START_WORDS.has(keyword)) {
      await db
        .prepare("UPDATE staff SET sms_opt_in = 1, sms_consent_at = ?1, sms_opted_out_at = NULL, updated_at = ?1 WHERE id = ?2")
        .bind(now, staff.id)
        .run();
    }
    await db
      .prepare(
        `INSERT INTO sms_log (id, staff_id, to_phone, kind, body, provider_id, status, error)
         VALUES (?1, ?2, ?3, 'inbound', ?4, ?5, 'received', NULL)`,
      )
      .bind(newId("sms"), staff?.id ?? null, from, body, params.MessageSid ?? null)
      .run();
  } catch (err) {
    console.error("inbound sms db error", String(err));
  }
  // HELP is answered by Twilio's own auto-reply; nothing for Sarah to do.
  if (keyword === "HELP" || keyword === "INFO") return;
  const to = env.STAFF_SMS_FORWARD_TO || "sarah@desertpaddleboards.com";
  const mail = forwardEmail({ staff, from, body, media, keyword });
  await sendEmail(env, db, { ...mail, to, kind: "sms_reply", staffId: staff?.id, replyTo: staff?.email || undefined });
}

/** Twilio's final word on a text. "sent"/"queued" are interim, so ignored. */
const FINAL = new Set(["delivered", "undelivered", "failed"]);

/** Record a delivery report on the matching sms_log row. Never downgrades a final status. */
export async function applyDeliveryStatus(db, params) {
  const status = String(params.MessageStatus ?? params.SmsStatus ?? "").toLowerCase();
  const sid = params.MessageSid ?? params.SmsSid;
  if (!sid || !FINAL.has(status)) return false;
  const error = status === "delivered" ? null : params.ErrorCode ? `twilio ${params.ErrorCode}` : status;
  try {
    const res = await db
      .prepare(
        `UPDATE sms_log SET status = ?1, error = ?2, status_at = ?3
          WHERE provider_id = ?4 AND status NOT IN ('delivered', 'undelivered')`,
      )
      .bind(status, error, nowIso(), sid)
      .run();
    return Boolean(res.meta?.changes);
  } catch (err) {
    console.error("sms status update failed", String(err));
    return false;
  }
}
