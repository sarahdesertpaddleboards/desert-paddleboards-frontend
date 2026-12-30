/**
 * POST /staff-api/shifts/:id/apply  { role, note? }
 * Put your name down for a shift as event staff, artist or teacher. Event staff
 * covers the lead and general spots: Sarah picks the lead and the trailer
 * driver when she confirms (see APPLY_ROLES). Needs a complete profile (Sarah
 * has to be able to pay you).
 * Re-applying after withdrawing is fine (and can change role); a shift Sarah
 * has turned you down for, or a role that's full, isn't open to you.
 */
import { isProfileComplete, requireStaff } from "../../../../server/staff/auth.js";
import { HttpError, cleanText, json, newId, nowIso, readJson } from "../../../../server/staff/http.js";
import { APPLY_ROLES, ROLE_LABELS, openSpotsFor, shiftTakesApplyRole } from "../../../../server/staff/roles.js";
import { getEventWithCounts, toPublicApplication, toPublicEvent } from "../../../../server/staff/shifts.js";

export async function onRequestPost(context) {
  const me = requireStaff(context);
  const db = context.env.STAFF_DB;
  const body = await readJson(context.request);
  const note = cleanText(body.note, 300);

  if (!isProfileComplete(me)) {
    throw new HttpError(400, "profile_incomplete", "Finish your profile (name, phone and payment details) first.");
  }

  const row = await getEventWithCounts(db, context.params.id);
  if (!row) throw new HttpError(404, "not_found", "That shift doesn't exist any more.");
  const event = toPublicEvent(row);
  const existing = await db
    .prepare("SELECT * FROM applications WHERE event_id = ?1 AND staff_id = ?2")
    .bind(event.id, me.id)
    .first();

  if (existing?.status === "confirmed") {
    return json(200, { application: toPublicApplication(existing) });
  }
  if (existing?.status === "declined") {
    throw new HttpError(409, "declined", "Sarah has picked someone else for this shift.");
  }
  if (event.status !== "open") throw new HttpError(409, "not_open", "This shift isn't taking names any more.");
  if (event.isPast) throw new HttpError(409, "past", "This shift has already started.");

  // Role: the one asked for, or the only one with room. "lead" from an older
  // page means event staff; the trailer is Sarah's call at confirm.
  const choices = APPLY_ROLES.filter((r) => shiftTakesApplyRole(event.roles, r) && openSpotsFor(event.roles, r) > 0);
  let role = body.role ? String(body.role) : choices.length === 1 ? choices[0] : null;
  if (role === "lead") role = "general";
  if (!APPLY_ROLES.includes(role) || !shiftTakesApplyRole(event.roles, role)) {
    throw new HttpError(400, "role_required", "Pick the role you'd like to work.");
  }
  if (openSpotsFor(event.roles, role) === 0) {
    throw new HttpError(409, "role_full", `${ROLE_LABELS[role]} is already filled on this shift.`);
  }

  // Must have read the handbook for this role before putting your name down.
  // Mirrors requiredBookKeyForRole in src/staff/playbooks.ts (kept in step here
  // because that file is TS content the Function can't import). Any ticked
  // version counts server-side; the UI also nudges to re-read a changed book.
  const requiredBook = role === "artist" ? { key: "talent", title: "Talent" } : { key: "crew", title: "Event Crew" };
  const hasRead = await db
    .prepare("SELECT 1 FROM playbook_ack WHERE staff_id = ?1 AND book_key = ?2")
    .bind(me.id, requiredBook.key)
    .first();
  if (!hasRead) {
    throw new HttpError(
      412,
      "handbook_unread",
      `Please read the ${requiredBook.title} handbook and tick that you've read it, then put your name down.`,
    );
  }

  const trailer = 0;

  const now = nowIso();
  if (existing) {
    await db
      .prepare("UPDATE applications SET status = 'applied', role = ?1, trailer = ?2, staff_note = ?3, updated_at = ?4 WHERE id = ?5")
      .bind(role, trailer, note, now, existing.id)
      .run();
  } else {
    await db
      .prepare(
        "INSERT INTO applications (id, event_id, staff_id, status, role, trailer, staff_note) VALUES (?1, ?2, ?3, 'applied', ?4, ?5, ?6)",
      )
      .bind(newId("app"), event.id, me.id, role, trailer, note)
      .run();
  }
  const fresh = await db
    .prepare("SELECT * FROM applications WHERE event_id = ?1 AND staff_id = ?2")
    .bind(event.id, me.id)
    .first();
  return json(200, { application: toPublicApplication(fresh) });
}
