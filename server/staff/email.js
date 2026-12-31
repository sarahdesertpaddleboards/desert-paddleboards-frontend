/**
 * Outbound email for the staff tool, via Resend's REST API (no SDK — keeps the
 * Pages Function bundle tiny). Every send is recorded in email_log.
 *
 * Env: RESEND_API_KEY (secret), STAFF_EMAIL_FROM, STAFF_EMAIL_REPLY_TO (vars).
 * Local mode (STAFF_ENV=local and no API key): nothing is sent; the caller may
 * surface the link directly. Never enable that outside local dev.
 */
import { newId } from "./http.js";
import { googleCalendarUrl } from "./calendar.js";
import { ARRIVE_EARLY_MINUTES, arrivalMs, clockTime, formatMoney, formatWhen } from "./shifts.js";

const BRAND_NAVY = "#1f3a4d";
const BRAND_TEAL = "#3e7c84";

export function isLocalMode(env) {
  return env.STAFF_ENV === "local" && !env.RESEND_API_KEY;
}

/** Made-up demo addresses (…@demo.invalid). The .invalid domain can never receive mail. */
export function isDemoAddress(email) {
  return /\.invalid$/i.test(String(email ?? "").trim());
}

async function logEmail(db, entry) {
  try {
    await db
      .prepare(
        `INSERT INTO email_log (id, staff_id, to_email, kind, subject, provider_id, status, error, event_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
      )
      .bind(
        newId("eml"),
        entry.staffId ?? null,
        entry.to,
        entry.kind,
        entry.subject,
        entry.providerId ?? null,
        entry.status,
        entry.error ?? null,
        entry.eventId ?? null,
      )
      .run();
  } catch (err) {
    console.error("email_log insert failed", String(err));
  }
}

/**
 * Send one email. Resolves to { ok, skipped?, error? } — never throws, so a
 * mail outage can't break the request that triggered it.
 */
export async function sendEmail(env, db, { to, subject, html, text, kind, staffId, eventId, attachments, replyTo }) {
  // Sample people for demos (scripts/staff-demo) use the reserved .invalid
  // domain: act as if sent so the demo reads normally, but never send.
  if (isDemoAddress(to)) {
    await logEmail(db, { to, subject, kind, staffId, eventId, status: "skipped", error: "demo_address" });
    return { ok: true, skipped: true };
  }
  if (!env.RESEND_API_KEY) {
    await logEmail(db, { to, subject, kind, staffId, eventId, status: "skipped", error: "RESEND_API_KEY not set" });
    return { ok: false, skipped: true, error: "not_configured" };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: env.STAFF_EMAIL_FROM || "Desert Paddleboards <sarah@desertpaddleboards.com>",
        to: [to],
        reply_to: replyTo || env.STAFF_EMAIL_REPLY_TO || undefined,
        subject,
        html,
        text,
        attachments: attachments?.length ? attachments : undefined,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = `${res.status} ${body?.message || body?.name || "resend_error"}`;
      await logEmail(db, { to, subject, kind, staffId, eventId, status: "failed", error });
      return { ok: false, error };
    }
    await logEmail(db, { to, subject, kind, staffId, eventId, status: "sent", providerId: body?.id });
    return { ok: true, id: body?.id };
  } catch (err) {
    await logEmail(db, { to, subject, kind, staffId, eventId, status: "failed", error: String(err) });
    return { ok: false, error: String(err) };
  }
}

// ---------------------------------------------------------------------------
// Templates

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** Shared wrapper: logo-free (images get blocked), brand colours, big button. */
function layout({ heading, bodyHtml, buttonLabel, buttonUrl, footnote, eyebrow = "Desert Paddleboards · Staff" }) {
  const button = buttonUrl
    ? `<p style="margin:28px 0;">
         <a href="${buttonUrl}" style="display:inline-block;background:${BRAND_NAVY};color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:14px 26px;border-radius:999px;">${escapeHtml(buttonLabel)}</a>
       </p>
       <p style="font-size:13px;color:#6b7280;word-break:break-all;">Or copy this link: <a href="${buttonUrl}" style="color:${BRAND_TEAL};">${buttonUrl}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f4f6f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1f2937;">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px;">
    <p style="margin:0 0 20px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:${BRAND_TEAL};font-weight:700;">${escapeHtml(eyebrow)}</p>
    <div style="background:#ffffff;border-radius:16px;padding:32px 28px;box-shadow:0 1px 3px rgba(0,0,0,.06);">
      <h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;color:${BRAND_NAVY};">${escapeHtml(heading)}</h1>
      <div style="font-size:16px;line-height:1.55;">${bodyHtml}</div>
      ${button}
      ${footnote ? `<p style="margin:24px 0 0;font-size:13px;color:#6b7280;">${footnote}</p>` : ""}
    </div>
    <p style="margin:20px 0 0;font-size:12px;color:#9ca3af;">Desert Paddleboards · Life is better on the water</p>
  </div></body></html>`;
}

export function loginLinkEmail({ name, url }) {
  const hi = name ? `Hi ${escapeHtml(name.split(" ")[0])},` : "Hi,";
  return {
    subject: "Your Desert Paddleboards staff login link",
    html: layout({
      heading: "Log in to the staff area",
      bodyHtml: `<p>${hi}</p><p>Tap the button to log in. The link works once and expires in 20 minutes.</p>`,
      buttonLabel: "Log me in",
      buttonUrl: url,
      footnote: "Didn't ask for this? You can ignore this email — nobody can log in without it.",
    }),
    text: `${hi}\n\nLog in to the Desert Paddleboards staff area (link works once, expires in 20 minutes):\n${url}\n\nDidn't ask for this? Ignore this email.`,
  };
}

export function inviteEmail({ name, url, invitedBy }) {
  const hi = name ? `Hi ${escapeHtml(name.split(" ")[0])},` : "Hi,";
  const by = invitedBy ? escapeHtml(invitedBy) : "Sarah";
  return {
    subject: "You're invited to the Desert Paddleboards staff area",
    html: layout({
      heading: "Welcome to the team",
      bodyHtml: `<p>${hi}</p>
        <p>${by} has set you up on the Desert Paddleboards staff area. This is where upcoming floats and events are posted — you pick the ones you'd like to work, and get a confirmation (with your pay) once you're on the roster.</p>
        <p>Tap the button to get started. You'll fill in a quick profile (name, phone, how you'd like to be paid) and you're in.</p>`,
      buttonLabel: "Set up my profile",
      buttonUrl: url,
      footnote: "No passwords to remember — whenever you need to log in, we'll email you a fresh link. This invite link is valid for 14 days.",
    }),
    text: `${hi}\n\n${by} has set you up on the Desert Paddleboards staff area, where upcoming floats and events are posted for you to pick the ones you'd like to work.\n\nGet started (valid 14 days):\n${url}\n\nNo passwords — whenever you need to log in, we'll email you a fresh link.`,
  };
}

const ROLE_NAMES = { lead: "Event lead", teacher: "Teacher", artist: "Artist", general: "Event staff" };

/** The shift facts both confirmation emails share, as HTML + text. */
function shiftDetails({ event, payCents, role, trailer, calendar }) {
  const when = formatWhen(event.start_at, event.end_at);
  const arrive = `${clockTime(arrivalMs(event.start_at))} (${ARRIVE_EARLY_MINUTES} min before the ${clockTime(Date.parse(event.start_at))} start)`;
  const where = [event.venue, event.city].filter(Boolean).join(", ");
  const address = event.address || event.venue_address || null;
  const pay = formatMoney(payCents);
  const roleLine = role ? `${ROLE_NAMES[role] || role}${trailer ? " + trailer driver" : ""}` : null;
  const payLine = trailer ? `${pay} (including the trailer)` : pay;
  const row = (label, value) =>
    value
      ? `<tr><td style="padding:6px 16px 6px 0;color:#6b7280;vertical-align:top;white-space:nowrap;">${label}</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(value)}</td></tr>`
      : "";
  const notes = event.notes
    ? `<p style="margin:16px 0 0;padding:12px 14px;background:#f4f6f7;border-radius:10px;">${escapeHtml(event.notes)}</p>`
    : "";
  const trailerNote =
    trailer
      ? `<p style="margin:16px 0 0;">You're also driving the trailer: picking up the boards, towing them to the event and back.</p>`
      : "";
  return {
    pay,
    html: `<table style="border-collapse:collapse;font-size:16px;margin:8px 0 0;">
        ${row("Event", event.title)}${row("Role", roleLine)}${row("When", when)}${row("Arrive by", arrive)}${row("Where", where)}${row("Address", address)}${row("Pay", payLine)}
      </table>${notes}${trailerNote}${calendarLink(calendar)}`,
    text:
      `Event: ${event.title}\n${roleLine ? `Role: ${roleLine}\n` : ""}When: ${when}\nArrive by: ${arrive}\n${where ? `Where: ${where}\n` : ""}${address ? `Address: ${address}\n` : ""}Pay: ${payLine}\n` +
      `${event.notes ? `\n${event.notes}\n` : ""}` +
      `${trailer ? "\nYou're also driving the trailer: picking up the boards, towing them to the event and back.\n" : ""}` +
      `${calendar ? `\nAdd it to your calendar: ${googleCalendarUrl(calendar)} (or open the attached event.ics)\n` : ""}`,
  };
}

/** "Add to calendar" line for confirmation emails (the .ics is attached too). */
function calendarLink(calendar) {
  if (!calendar) return "";
  return `<p style="margin:16px 0 0;font-size:14px;">📅 <a href="${escapeHtml(googleCalendarUrl(calendar))}" style="color:${BRAND_TEAL};">Add to Google Calendar</a> · or open the attached <strong>event.ics</strong> for Apple or Outlook.</p>`;
}

function shortDateOf(event) {
  return new Date(event.start_at).toLocaleDateString("en-US", {
    timeZone: "America/Phoenix",
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

/** "You're confirmed" — sent from Sarah when she puts someone on a shift. Pay is locked in. */
export function shiftConfirmedEmail({ name, event, payCents, role, trailer, url, confirmedBy, calendar }) {
  const by = confirmedBy ? confirmedBy.split(" ")[0] : "Sarah";
  const first = name ? name.split(" ")[0] : null;
  const hi = first ? `Hi ${escapeHtml(first)},` : "Hi,";
  const d = shiftDetails({ event, payCents, role, trailer, calendar });
  return {
    subject: `You're confirmed: ${event.title}, ${shortDateOf(event)}`,
    html: layout({
      heading: "You're on the roster",
      bodyHtml: `<p>${hi}</p><p>${escapeHtml(by)} has confirmed you for this event:</p>${d.html}
        <p style="margin-top:16px;">Your pay is locked in at <strong>${escapeHtml(d.pay)}</strong>. Sarah will mark it paid in the staff area once it's sent.</p>`,
      buttonLabel: "View my events",
      buttonUrl: url,
      footnote: "Can't make it after all? Reply to this email or text Sarah as soon as you can so she can find cover.",
    }),
    text:
      `${first ? `Hi ${first},` : "Hi,"}\n\n${by} has confirmed you for this event:\n\n${d.text}` +
      `\nYour pay is locked in at ${d.pay}. Sarah will mark it paid in the staff area once it's sent.\n\n` +
      `View your events: ${url}\n\nCan't make it after all? Reply to this email or text Sarah so she can find cover.`,
  };
}

/**
 * Someone new, put straight on a shift: the confirmation and the invite in one
 * email. The button is their 14-day invite link; after a quick profile they
 * see the shift under "Your upcoming shifts".
 */
export function assignedInviteEmail({ name, event, payCents, role, trailer, url, invitedBy, calendar }) {
  const first = name ? name.split(" ")[0] : null;
  const hi = first ? `Hi ${escapeHtml(first)},` : "Hi,";
  const by = invitedBy ? escapeHtml(invitedBy.split(" ")[0]) : "Sarah";
  const d = shiftDetails({ event, payCents, role, trailer, calendar });
  return {
    subject: `You're on the team: ${event.title}, ${shortDateOf(event)}`,
    html: layout({
      heading: "Welcome to the team",
      bodyHtml: `<p>${hi}</p><p>${by} has put you on this Desert Paddleboards event:</p>${d.html}
        <p style="margin-top:16px;">Your pay is locked in at <strong>${escapeHtml(d.pay)}</strong>.</p>
        <p>Tap the button to set up your staff profile (name, phone, and how you'd like to be paid). That's where you'll see this event, pick up more, and see when you've been paid.</p>`,
      buttonLabel: "Set up my profile",
      buttonUrl: url,
      footnote: "No passwords: whenever you need to log in, we'll email you a fresh link. This link is valid for 14 days. Can't make the event? Reply to this email.",
    }),
    text:
      `${first ? `Hi ${first},` : "Hi,"}\n\n${invitedBy ? invitedBy.split(" ")[0] : "Sarah"} has put you on this Desert Paddleboards event:\n\n${d.text}` +
      `\nYour pay is locked in at ${d.pay}.\n\nSet up your staff profile (valid 14 days):\n${url}\n\n` +
      `No passwords: whenever you need to log in, we'll email you a fresh link. Can't make the event? Reply to this email.`,
  };
}

const PAYOUT_LABELS = { venmo: "Venmo", zelle: "Zelle", cashapp: "Cash App", paypal: "PayPal", check: "check", other: "" };

/** "Your pay is on its way" — sent when Sarah marks one or more shifts paid. */
export function paymentSentEmail({ name, items, note, payoutMethod, payoutHandle, url }) {
  const first = name ? name.split(" ")[0] : null;
  const hi = first ? `Hi ${escapeHtml(first)},` : "Hi,";
  const total = formatMoney(items.reduce((sum, i) => sum + (i.payCents ?? 0), 0));
  const day = (iso) =>
    new Date(iso).toLocaleDateString("en-US", { timeZone: "America/Phoenix", weekday: "short", month: "short", day: "numeric" });
  const via = PAYOUT_LABELS[payoutMethod] ? `${PAYOUT_LABELS[payoutMethod]}${payoutHandle ? ` (${payoutHandle})` : ""}` : null;
  const rows = items
    .map(
      (i) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7280;white-space:nowrap;">${escapeHtml(day(i.startAt))}</td><td style="padding:6px 16px 6px 0;">${escapeHtml(i.title)}</td><td style="padding:6px 0;text-align:right;font-weight:600;">${escapeHtml(formatMoney(i.payCents))}</td></tr>`,
    )
    .join("");
  const totalRow =
    items.length > 1
      ? `<tr><td></td><td style="padding:10px 16px 0 0;border-top:1px solid #e5e7eb;font-weight:600;">Total</td><td style="padding:10px 0 0;border-top:1px solid #e5e7eb;text-align:right;font-weight:700;">${escapeHtml(total)}</td></tr>`
      : "";
  const noteHtml = note
    ? `<p style="margin:16px 0 0;padding:12px 14px;background:#f4f6f7;border-radius:10px;">Note from Sarah: ${escapeHtml(note)}</p>`
    : "";
  return {
    subject: `Paid: ${total} from Desert Paddleboards`,
    html: layout({
      heading: "Your pay is on its way",
      bodyHtml: `<p>${hi}</p><p>Sarah has sent <strong>${escapeHtml(total)}</strong>${via ? ` by ${escapeHtml(via)}` : ""} for:</p>
        <table style="border-collapse:collapse;font-size:16px;margin:8px 0 0;width:100%;">${rows}${totalRow}</table>${noteHtml}
        <p style="margin-top:16px;">It may take a little while to show up, depending on how it was sent. Thanks for your work!</p>`,
      buttonLabel: "See my earnings",
      buttonUrl: url,
      footnote: "Something not right, or it hasn't arrived in a couple of days? Reply to this email.",
    }),
    text:
      `${first ? `Hi ${first},` : "Hi,"}\n\nSarah has sent ${total}${via ? ` by ${via}` : ""} for:\n\n` +
      items.map((i) => `- ${day(i.startAt)}: ${i.title}, ${formatMoney(i.payCents)}`).join("\n") +
      `${items.length > 1 ? `\nTotal: ${total}` : ""}\n${note ? `\nNote from Sarah: ${note}\n` : ""}` +
      `\nSee your earnings: ${url}\n\nSomething not right, or it hasn't arrived in a couple of days? Reply to this email.`,
  };
}

/** Sarah took someone off a shift they were confirmed for (she can choose not to send this). */
export function removedFromShiftEmail({ name, event, url }) {
  const first = name ? name.split(" ")[0] : null;
  const hi = first ? `Hi ${escapeHtml(first)},` : "Hi,";
  const when = formatWhen(event.start_at, event.end_at);
  const where = [event.venue, event.city].filter(Boolean).join(", ");
  return {
    subject: `Change: you're no longer on ${event.title}, ${shortDateOf(event)}`,
    html: layout({
      heading: "Event change",
      bodyHtml: `<p>${hi}</p><p>Sarah has taken you off this event, so you don't need to come:</p>
        <p style="margin:12px 0;padding:12px 14px;background:#f4f6f7;border-radius:10px;"><strong>${escapeHtml(event.title)}</strong><br>${escapeHtml(when)}${where ? `<br>${escapeHtml(where)}` : ""}</p>
        <p>If that's a surprise, reply to this email or text Sarah.</p>`,
      buttonLabel: "View my events",
      buttonUrl: url,
    }),
    text: `${first ? `Hi ${first},` : "Hi,"}\n\nSarah has taken you off this event, so you don't need to come:\n\n${event.title}\n${when}${where ? `\n${where}` : ""}\n\nIf that's a surprise, reply to this email or text Sarah.\n\nYour events: ${url}`,
  };
}

/** The whole shift was cancelled. Sent to everyone confirmed (Sarah can untick it). */
export function shiftCancelledEmail({ name, event, note, url }) {
  const first = name ? name.split(" ")[0] : null;
  const hi = first ? `Hi ${escapeHtml(first)},` : "Hi,";
  const when = formatWhen(event.start_at, event.end_at);
  const where = [event.venue, event.city].filter(Boolean).join(", ");
  const noteHtml = note
    ? `<p style="margin:12px 0;padding:12px 14px;background:#f4f6f7;border-radius:10px;"><strong>Note from Sarah:</strong> ${escapeHtml(note)}</p>`
    : "";
  return {
    subject: `Cancelled: ${event.title}, ${shortDateOf(event)}`,
    html: layout({
      heading: "Event cancelled",
      bodyHtml: `<p>${hi}</p><p>This event has been cancelled, so you don't need to come:</p>
        <p style="margin:12px 0;padding:12px 14px;background:#f4f6f7;border-radius:10px;"><strong>${escapeHtml(event.title)}</strong><br>${escapeHtml(when)}${where ? `<br>${escapeHtml(where)}` : ""}</p>
        ${noteHtml}<p>Questions? Reply to this email or text Sarah.</p>`,
      buttonLabel: "View my events",
      buttonUrl: url,
    }),
    text:
      `${first ? `Hi ${first},` : "Hi,"}\n\nThis event has been cancelled, so you don't need to come:\n\n${event.title}\n${when}${where ? `\n${where}` : ""}\n` +
      `${note ? `\nNote from Sarah: ${note}\n` : ""}\nQuestions? Reply to this email or text Sarah.\n\nYour events: ${url}`,
  };
}

/**
 * Day-before reminder. Everyone confirmed gets the when/where/notes; the
 * person in charge (event lead, or the artist if there's no lead) also gets
 * the venue's private contact.
 */
export function shiftReminderEmail({ name, event, role, trailer, inCharge, contact, url, calendar }) {
  const first = name ? name.split(" ")[0] : null;
  const hi = first ? `Hi ${escapeHtml(first)},` : "Hi,";
  const d = shiftDetails({ event, payCents: null, role, trailer, calendar });
  const html = d.html.replace(/<tr><td[^>]*>Pay<\/td>.*?<\/tr>/, "");
  const text = d.text.replace(/^Pay: .*\n/m, "");
  const contactLine = [contact?.contactName, contact?.contactPhone].filter(Boolean).join(", ");
  const leadHtml = inCharge
    ? `<p style="margin:16px 0 0;padding:12px 14px;background:#fff7e6;border-radius:10px;"><strong>You're in charge of this one.</strong>${
        contactLine ? ` On-site contact: <strong>${escapeHtml(contactLine)}</strong>. Please keep this number to yourself.` : " Sarah will share the on-site contact if there is one."
      }</p>`
    : "";
  const leadText = inCharge
    ? `\nYou're in charge of this one.${contactLine ? ` On-site contact: ${contactLine}. Please keep this number to yourself.` : ""}\n`
    : "";
  return {
    subject: `Reminder: ${event.title}, ${shortDateOf(event)}`,
    html: layout({
      heading: "Your event is coming up",
      bodyHtml: `<p>${hi}</p><p>A reminder that you're working this event:</p>${html}${leadHtml}`,
      buttonLabel: "View my events",
      buttonUrl: url,
      footnote: "Can't make it? Text Sarah right away so she can find cover.",
    }),
    text: `${first ? `Hi ${first},` : "Hi,"}\n\nA reminder that you're working this event:\n\n${text}${leadText}\nYour events: ${url}\n\nCan't make it? Text Sarah right away so she can find cover.`,
  };
}

// ---------------------------------------------------------------------------
// Customer booking emails (native booking engine). Eyebrow is the plain brand,
// not "· Staff" — these go to paying customers, not the team.

const SUPPORT_PHONE = "602.456.0884";

/** Sent to the customer when a native booking is paid. */
export function bookingConfirmationEmail({ name, title, startAt, endAt, venue, address, qty, totalCents, cardCents, giftCents, receiptUrl }) {
  const first = name ? escapeHtml(name.split(" ")[0]) : "there";
  const whenLine = formatWhen(startAt, endAt);
  const whereLine = [venue, address].filter(Boolean).join(" · ");
  const paidBits = [];
  if (giftCents > 0) paidBits.push(`${formatMoney(giftCents)} gift certificate`);
  if (cardCents > 0) paidBits.push(`${formatMoney(cardCents)} on your card`);
  const rows = [
    ["What", escapeHtml(title)],
    ["When", escapeHtml(whenLine)],
    whereLine ? ["Where", escapeHtml(whereLine)] : null,
    ["Tickets", String(qty)],
    ["Paid", `${escapeHtml(formatMoney(totalCents))}${paidBits.length ? ` (${paidBits.join(" + ")})` : ""}`],
  ].filter(Boolean);
  const table = `<table style="width:100%;border-collapse:collapse;margin:12px 0 0;">${rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#6b7280;font-size:14px;vertical-align:top;white-space:nowrap;">${k}</td><td style="padding:6px 0;font-size:15px;font-weight:600;">${v}</td></tr>`,
    )
    .join("")}</table>`;
  const footnote = `Plans change? Reply to this email or call <strong>${SUPPORT_PHONE}</strong> and we'll sort out a reschedule or credit. We can't refund within 24 hours of the event.${
    receiptUrl ? ` <a href="${escapeHtml(receiptUrl)}" style="color:${BRAND_TEAL};">View your payment receipt</a>.` : ""
  }`;
  const text = `Hi ${name ? name.split(" ")[0] : "there"}, you're booked in.\n\nWhat: ${title}\nWhen: ${whenLine}\n${
    whereLine ? `Where: ${whereLine}\n` : ""
  }Tickets: ${qty}\nPaid: ${formatMoney(totalCents)}\n\nPlans change? Reply to this email or call ${SUPPORT_PHONE} — we'll sort out a reschedule or credit. We can't refund within 24 hours of the event.`;
  return {
    subject: `You're booked: ${title}`,
    html: layout({ eyebrow: "Desert Paddleboards", heading: "You're booked in 🌊", bodyHtml: `<p>Hi ${first}, you're all set — we can't wait to see you on the water.</p>${table}`, footnote }),
    text,
  };
}

/** Internal heads-up to the business for every website booking (not sent to the customer). */
export function bookingOwnerAlertEmail({ name, email, phone, title, startAt, endAt, venue, address, qty, totalCents, cardCents, giftCents, orderId }) {
  const whenLine = formatWhen(startAt, endAt);
  const whereLine = [venue, address].filter(Boolean).join(" · ");
  const paidBits = [];
  if (giftCents > 0) paidBits.push(`${formatMoney(giftCents)} gift certificate`);
  if (cardCents > 0) paidBits.push(`${formatMoney(cardCents)} card`);
  const rows = [
    ["Customer", escapeHtml(name || "—")],
    ["Email", escapeHtml(email || "—")],
    phone ? ["Phone", escapeHtml(phone)] : null,
    ["What", escapeHtml(title)],
    ["When", escapeHtml(whenLine)],
    whereLine ? ["Where", escapeHtml(whereLine)] : null,
    ["Tickets", String(qty)],
    ["Paid", `${escapeHtml(formatMoney(totalCents))}${paidBits.length ? ` (${paidBits.join(" + ")})` : ""}`],
    ["Order", escapeHtml(orderId || "—")],
  ].filter(Boolean);
  const table = `<table style="width:100%;border-collapse:collapse;margin:12px 0 0;">${rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#6b7280;font-size:14px;vertical-align:top;white-space:nowrap;">${k}</td><td style="padding:6px 0;font-size:15px;font-weight:600;">${v}</td></tr>`,
    )
    .join("")}</table>`;
  const text = `New website booking.\n\nCustomer: ${name || "—"} (${email || "—"})${phone ? ` · ${phone}` : ""}\nWhat: ${title}\nWhen: ${whenLine}\n${
    whereLine ? `Where: ${whereLine}\n` : ""
  }Tickets: ${qty}\nPaid: ${formatMoney(totalCents)}\nOrder: ${orderId || "—"}`;
  return {
    subject: `New booking · ${title} · ${name || email || "customer"}`,
    html: layout({ eyebrow: "Desert Paddleboards", heading: "New booking 🛶", bodyHtml: `<p>A booking just came in on the website.</p>${table}`, footnote: "Automatic alert for every website booking — manage it in the staff dashboard." }),
    text,
  };
}

/** Sent to the customer when staff refund a booking to their card. */
export function bookingRefundedEmail({ name, title, amountCents, giftCents = 0, partial }) {
  const first = name ? escapeHtml(name.split(" ")[0]) : "there";
  const amt = formatMoney(amountCents);
  const bodyHtml = `<p>Hi ${first}, we've refunded <strong>${escapeHtml(amt)}</strong> for <strong>${escapeHtml(title)}</strong>${
    partial ? " (a partial refund)" : ""
  }.</p><p>It'll show back on the card you paid with within a few business days, depending on your bank.</p>${
    giftCents > 0 ? `<p>We've also put <strong>${escapeHtml(formatMoney(giftCents))}</strong> back on your gift certificate.</p>` : ""
  }`;
  const text = `Hi ${name ? name.split(" ")[0] : "there"}, we've refunded ${amt} for ${title}${
    partial ? " (a partial refund)" : ""
  }. It'll show back on your card within a few business days.${
    giftCents > 0 ? ` We've also put ${formatMoney(giftCents)} back on your gift certificate.` : ""
  }`;
  return {
    subject: `Refunded: ${title}`,
    html: layout({ eyebrow: "Desert Paddleboards", heading: "Your refund is on its way", bodyHtml, footnote: `Questions? Reply to this email or call ${SUPPORT_PHONE}.` }),
    text,
  };
}

/** Sent to the customer when staff give credit instead of a cash refund. */
export function bookingCreditEmail({ name, title, amountCents, code }) {
  const first = name ? escapeHtml(name.split(" ")[0]) : "there";
  const amt = formatMoney(amountCents);
  const bodyHtml = `<p>Hi ${first}, sorry you can't make <strong>${escapeHtml(title)}</strong>. We've added <strong>${escapeHtml(
    amt,
  )}</strong> of credit for you to use on a future booking.</p><p style="margin:18px 0 6px;font-size:15px;color:#6b7280;">Your credit code</p><p style="font-size:22px;font-weight:700;letter-spacing:.06em;color:${BRAND_NAVY};margin:0 0 8px;">${escapeHtml(
    code,
  )}</p><p style="font-size:14px;color:#6b7280;">Enter it at checkout next time you book — it never expires.</p>`;
  const text = `Hi ${name ? name.split(" ")[0] : "there"}, we've added ${amt} of credit for a future booking.\n\nYour credit code: ${code}\n\nEnter it at checkout next time you book — it never expires.`;
  return {
    subject: `Your ${amt} credit from Desert Paddleboards`,
    html: layout({ eyebrow: "Desert Paddleboards", heading: "Here's your credit 💧", bodyHtml, footnote: `Questions? Reply to this email or call ${SUPPORT_PHONE}.` }),
    text,
  };
}
