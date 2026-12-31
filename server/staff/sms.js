/**
 * Text messages for the staff tool, via Twilio's REST API (no SDK). Texts go
 * out alongside the emails because most staff check their phone, not email.
 * Every send is recorded in sms_log.
 *
 * Env:
 *   TWILIO_ACCOUNT_SID   (var)    the account (starts AC…)
 *   TWILIO_AUTH_TOKEN    (secret) never in code or chat
 *   TWILIO_FROM          (var)    the toll-free number, E.164 (+18885551234)
 *   SMS_TEST_NUMBERS     (var, optional) comma list of E.164 numbers. When
 *       set, ONLY these numbers get texts (everyone else is logged as
 *       "test_mode"). Use it until the toll-free number is verified.
 *
 * Who gets texts: only staff who ticked "Text me shift updates"
 * (staff.sms_opt_in = 1), except login links, which they ask for themselves.
 * Replies of STOP are handled by Twilio; a send that fails with 21610
 * ("unsubscribed") turns their opt-in off here too.
 */
import { newId, nowIso } from "./http.js";
import { toE164 } from "./phone.js";
import { arrivalMs, clockTime, formatMoney } from "./shifts.js";

export const SMS_BRAND = "Desert Paddleboards";

export { PHONE_HELP, readPhone, toE164 } from "./phone.js";

export function smsConfigured(env) {
  return Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM);
}

function testNumbers(env) {
  return String(env.SMS_TEST_NUMBERS || "")
    .split(",")
    .map((n) => toE164(n))
    .filter(Boolean);
}

/** Can this staff member get notification texts? */
export function wantsTexts(staff) {
  return Boolean(staff && staff.sms_opt_in && toE164(staff.phone));
}

async function logSms(db, entry) {
  try {
    await db
      .prepare(
        `INSERT INTO sms_log (id, staff_id, to_phone, kind, body, provider_id, status, error, event_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
      )
      .bind(
        newId("sms"),
        entry.staffId ?? null,
        entry.to ?? "",
        entry.kind,
        entry.body,
        entry.providerId ?? null,
        entry.status,
        entry.error ?? null,
        entry.eventId ?? null,
      )
      .run();
  } catch (err) {
    console.error("sms_log insert failed", String(err));
  }
}

/**
 * Send one text. Resolves to { ok, skipped?, error? } and never throws, so a
 * texting outage can't break the request that triggered it.
 */
export async function sendSms(env, db, { to, body, kind, staffId, eventId }) {
  const phone = toE164(to);
  if (!phone) {
    await logSms(db, { to: String(to ?? ""), body, kind, staffId, eventId, status: "skipped", error: "no_valid_phone" });
    return { ok: false, skipped: true, error: "no_valid_phone" };
  }
  // Demo people (scripts/staff-demo) have fictional 555-01xx numbers: act as
  // if sent, never send.
  if (/^\+1\d{3}55501\d{2}$/.test(phone)) {
    await logSms(db, { to: phone, body, kind, staffId, eventId, status: "skipped", error: "demo_number" });
    return { ok: true, skipped: true };
  }
  // Test site: hold everything but sign-in links (see messagesHeld in email.js).
  if (env.STAFF_HOLD_MESSAGES === "1" && kind !== "login_link") {
    await logSms(db, { to: phone, body, kind, staffId, eventId, status: "skipped", error: "held_test_site" });
    return { ok: true, skipped: true };
  }
  if (!smsConfigured(env)) {
    if (env.STAFF_ENV === "local") console.log(`[staff-api] LOCAL text to ${phone}: ${body}`);
    await logSms(db, { to: phone, body, kind, staffId, eventId, status: "skipped", error: "twilio_not_configured" });
    return { ok: false, skipped: true, error: "not_configured" };
  }
  const allow = testNumbers(env);
  if (allow.length && !allow.includes(phone)) {
    await logSms(db, { to: phone, body, kind, staffId, eventId, status: "skipped", error: "test_mode" });
    return { ok: false, skipped: true, error: "test_mode" };
  }
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
      method: "POST",
      headers: {
        authorization: `Basic ${btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`)}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        To: phone,
        From: env.TWILIO_FROM,
        Body: body,
        // Twilio reports delivered / undelivered here (functions/staff-api/sms/status.js).
        StatusCallback: `${env.STAFF_SITE_URL || "https://desertpaddleboards.com"}/staff-api/sms/status`,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = `${res.status} ${data?.code ?? ""} ${data?.message ?? "twilio_error"}`.trim();
      await logSms(db, { to: phone, body, kind, staffId, eventId, status: "failed", error });
      // 21610: they replied STOP. Respect it here too.
      if (data?.code === 21610 && staffId) {
        await db
          .prepare("UPDATE staff SET sms_opt_in = 0, sms_opted_out_at = ?1, updated_at = ?1 WHERE id = ?2")
          .bind(nowIso(), staffId)
          .run()
          .catch(() => {});
      }
      return { ok: false, error };
    }
    await logSms(db, { to: phone, body, kind, staffId, eventId, status: "sent", providerId: data?.sid });
    return { ok: true, id: data?.sid };
  } catch (err) {
    await logSms(db, { to: phone, body, kind, staffId, eventId, status: "failed", error: String(err) });
    return { ok: false, error: String(err) };
  }
}

/** Text a staff member if they've opted in. Resolves to the send result or { skipped }. */
export async function textStaff(env, db, staff, kind, body, { eventId } = {}) {
  if (!wantsTexts(staff)) return { ok: false, skipped: true, error: "not_opted_in" };
  return sendSms(env, db, { to: staff.phone, body, kind, staffId: staff.id, eventId });
}

// ---------------------------------------------------------------------------
// Message text. Plain ASCII (no emoji or curly quotes) keeps each text to as
// few 160-character segments as possible. Every message starts with the brand.

const ROLE_NAMES = { lead: "event lead", teacher: "teacher", artist: "artist", general: "event staff" };

function shortWhen(startAt) {
  const d = new Date(startAt);
  const day = d.toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" });
  const time = d
    .toLocaleTimeString("en-US", { timeZone: "America/Phoenix", hour: "numeric", minute: "2-digit" })
    .replace(":00", "")
    .replace(/[\s ]*(AM|PM)/, (_, m) => m.toLowerCase());
  return `${day}, ${time}`;
}

/** "Tue, Dec 15: arrive 4:45pm, starts 5:30pm" */
function dayAndArrival(startAt) {
  const day = new Date(startAt).toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" });
  return `${day}: arrive ${clockTime(arrivalMs(startAt), "short")}, starts ${clockTime(Date.parse(startAt), "short")}`;
}

export function welcomeText() {
  return `${SMS_BRAND}: You're signed up for staff shift texts (confirmations, changes, pay). Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to opt out.`;
}

export function loginLinkText(url) {
  return `${SMS_BRAND}: Your staff login link (works once, expires in 20 min): ${url}`;
}

export function shiftConfirmedText({ event, payCents, role, trailer, url }) {
  const roleName = ROLE_NAMES[role] || "crew";
  const where = event.venue ? ` at ${event.venue}` : "";
  const pay = `${formatMoney(payCents)}${trailer ? " incl. trailer" : ""}`;
  return `${SMS_BRAND}: You're confirmed for ${event.title}${where}, ${dayAndArrival(event.start_at)}, as ${roleName}${trailer ? " + trailer driver" : ""}. Pay ${pay}. Details: ${url}`;
}

export function paymentSentText({ totalCents, count, url }) {
  return `${SMS_BRAND}: Sarah has sent ${formatMoney(totalCents)} for ${count} shift${count === 1 ? "" : "s"}. See it here: ${url}`;
}

/** Day-before reminder. The person in charge also gets the private on-site contact. */
export function shiftReminderText({ event, role, trailer, inCharge, contact, address, url }) {
  const roleName = ROLE_NAMES[role] || "crew";
  const where = event.venue ? ` at ${event.venue}` : "";
  const addr = address ? ` Address: ${address}.` : "";
  const contactLine = [contact?.contactName, contact?.contactPhone].filter(Boolean).join(" ");
  const lead = inCharge ? ` You're in charge.${contactLine ? ` On-site contact: ${contactLine} (please keep private).` : ""}` : "";
  return `${SMS_BRAND}: Reminder, ${event.title}${where}, ${dayAndArrival(event.start_at)}, as ${roleName}${trailer ? " + trailer" : ""}.${addr}${lead} Details: ${url}`;
}

export function shiftCancelledText({ event, url }) {
  return `${SMS_BRAND}: Cancelled - ${event.title}, ${shortWhen(event.start_at)} is cancelled. You don't need to come. Questions? Text Sarah. ${url}`;
}

export function removedFromShiftText({ event, url }) {
  return `${SMS_BRAND}: Change - Sarah has taken you off ${event.title}, ${shortWhen(event.start_at)}. You don't need to come. Questions? Text Sarah. ${url}`;
}
