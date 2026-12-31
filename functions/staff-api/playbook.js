/**
 * GET  /staff-api/playbook — my handbook read-acknowledgements (which Staff
 *      Books I've ticked, and the version I ticked).
 * POST /staff-api/playbook { bookKey, bookVersion } — record that I've read and
 *      understood a book. Upserts, so re-reading a new version updates my tick.
 */
import { requireStaff } from "../../server/staff/auth.js";
import { HttpError, cleanText, json, newId, nowIso, readJson } from "../../server/staff/http.js";

const BOOK_KEYS = new Set(["crew", "lead", "talent"]);

export async function onRequestGet(context) {
  const staff = requireStaff(context);
  const db = context.env.STAFF_DB;
  const { results } = await db
    .prepare("SELECT book_key, book_version, acked_at FROM playbook_ack WHERE staff_id = ?1")
    .bind(staff.id)
    .all();
  return json(200, {
    acks: (results || []).map((r) => ({ bookKey: r.book_key, bookVersion: r.book_version, ackedAt: r.acked_at })),
  });
}

export async function onRequestPost(context) {
  const staff = requireStaff(context);
  const db = context.env.STAFF_DB;
  const body = await readJson(context.request);
  const bookKey = cleanText(body.bookKey, 20);
  const bookVersion = cleanText(body.bookVersion, 20);
  if (!bookKey || !BOOK_KEYS.has(bookKey)) throw new HttpError(400, "bad_book", "Unknown handbook.");
  if (!bookVersion) throw new HttpError(400, "bad_version", "Missing handbook version.");

  const now = nowIso();
  await db
    .prepare(
      `INSERT INTO playbook_ack (id, staff_id, book_key, book_version, acked_at)
            VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT (staff_id, book_key)
       DO UPDATE SET book_version = excluded.book_version, acked_at = excluded.acked_at`,
    )
    .bind(newId("pbk"), staff.id, bookKey, bookVersion, now)
    .run();
  return json(200, { ack: { bookKey, bookVersion, ackedAt: now } });
}
