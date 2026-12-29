/**
 * POST /staff-api/admin/events/:id/cancel  { notify?, note? }
 * Cancel a shift and, unless Sarah unticks it (notify: false), email (and text,
 * if they opted in) everyone confirmed that it's off. Applicants aren't told.
 * Calling it on a shift that's already cancelled just sends the notices, so
 * Sarah can tell people about a shift she cancelled before this existed.
 * Each person is told once: anyone already sent a cancel notice for this shift
 * (email_log kind 'cancelled') is skipped.
 */
import { requireAdmin } from "../../../../../server/staff/auth.js";
import { isLocalMode, sendEmail, shiftCancelledEmail } from "../../../../../server/staff/email.js";
import { HttpError, json, nowIso, readJson } from "../../../../../server/staff/http.js";
import { loadEventDetail } from "../../../../../server/staff/shifts.js";
import { shiftCancelledText, textStaff } from "../../../../../server/staff/sms.js";

export async function onRequestPost(context) {
  requireAdmin(context);
  const { env, request } = context;
  const db = env.STAFF_DB;
  const id = context.params.id;
  const body = await readJson(request);
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";

  const event = await db.prepare("SELECT * FROM events WHERE id = ?1").bind(id).first();
  if (!event) throw new HttpError(404, "not_found", "No such shift.");
  if (event.status !== "cancelled") {
    await db.prepare("UPDATE events SET status = 'cancelled', updated_at = ?1 WHERE id = ?2").bind(nowIso(), id).run();
  }

  const notified = [];
  const failed = [];
  let skipped = 0;
  const upcoming = Date.parse(event.start_at) > Date.now();
  if (body.notify !== false && upcoming) {
    const { results: people } = await db
      .prepare(
        `SELECT s.* FROM applications a JOIN staff s ON s.id = a.staff_id
          WHERE a.event_id = ?1 AND a.status = 'confirmed'`,
      )
      .bind(id)
      .all();
    const url = `${new URL(request.url).origin}/staff`;
    const ev = { ...event, status: "cancelled" };
    for (const person of people) {
      if (person.status === "inactive") continue;
      const mail = shiftCancelledEmail({ name: person.name, event: ev, note, url });
      const already = await db
        .prepare("SELECT 1 FROM email_log WHERE kind = 'cancelled' AND status = 'sent' AND staff_id = ?1 AND subject = ?2 LIMIT 1")
        .bind(person.id, mail.subject)
        .first();
      if (already) {
        skipped++;
        continue;
      }
      let emailed = false;
      if (isLocalMode(env)) {
        console.log(`[staff-api] LOCAL cancel notice to ${person.email} for ${event.title}`);
        emailed = true;
      } else {
        emailed = (await sendEmail(env, db, { ...mail, to: person.email, kind: "cancelled", staffId: person.id, eventId: id })).ok;
      }
      const texted = (await textStaff(env, db, person, "cancelled", shiftCancelledText({ event: ev, url }), { eventId: id })).ok;
      (emailed || texted ? notified : failed).push(person.name || person.email);
    }
  }
  return json(200, { ...(await loadEventDetail(db, id)), notified, failed, skipped });
}

