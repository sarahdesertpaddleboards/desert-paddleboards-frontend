/**
 * GET /staff-api/admin/events/:id/messages — every email and text sent about
 * this shift (confirmations, reminders, removals, cancellations), oldest
 * first, with whether it went through. Admins only.
 */
import { requireAdmin } from "../../../../../server/staff/auth.js";
import { json } from "../../../../../server/staff/http.js";

export async function onRequestGet(context) {
  requireAdmin(context);
  const db = context.env.STAFF_DB;
  const id = context.params.id;
  const { results } = await db
    .prepare(
      `SELECT 'email' AS channel, l.id, l.staff_id, l.kind, l.status, l.error, l.created_at, NULL AS status_at, l.to_email AS sent_to
         FROM email_log l WHERE l.event_id = ?1
       UNION ALL
       SELECT 'sms', l.id, l.staff_id, l.kind, l.status, l.error, l.created_at, l.status_at, l.to_phone
         FROM sms_log l WHERE l.event_id = ?1
       ORDER BY created_at`,
    )
    .bind(id)
    .all();
  return json(200, {
    messages: results.map((r) => ({
      id: r.id,
      channel: r.channel,
      staffId: r.staff_id,
      kind: r.kind,
      status: r.status,
      error: r.error,
      createdAt: r.created_at,
      statusAt: r.status_at,
      to: r.sent_to,
    })),
  });
}
