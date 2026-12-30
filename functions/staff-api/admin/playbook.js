/**
 * GET /staff-api/admin/playbook — every staff member's handbook
 * acknowledgements, keyed by staff id, so Sarah can see who has read and
 * understood each Staff Book (and which version).
 */
import { requireAdmin } from "../../../server/staff/auth.js";
import { json } from "../../../server/staff/http.js";

export async function onRequestGet(context) {
  requireAdmin(context);
  const db = context.env.STAFF_DB;
  const { results } = await db
    .prepare("SELECT staff_id, book_key, book_version, acked_at FROM playbook_ack")
    .all();
  const byStaff = {};
  for (const r of results || []) {
    (byStaff[r.staff_id] ||= []).push({ bookKey: r.book_key, bookVersion: r.book_version, ackedAt: r.acked_at });
  }
  return json(200, { acks: byStaff });
}
