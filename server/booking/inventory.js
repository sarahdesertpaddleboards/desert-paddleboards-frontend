/**
 * Seat inventory — the ONE place booking_sessions.seats_sold is changed.
 *
 * D1/SQLite has no interactive transactions, so we claim seats with a single
 * conditional UPDATE: it only succeeds if there's room right now, which makes
 * the "last seat" race safe (two concurrent buyers can't both win). Every
 * checkout MUST claim before charging and release on any failure/refund.
 */

/**
 * Atomically try to take `qty` seats on an open session.
 * Returns true if the seats were claimed, false if there wasn't room.
 */
export async function claimSeats(db, sessionId, qty) {
  const res = await db
    .prepare(
      `UPDATE booking_sessions
          SET seats_sold = seats_sold + ?2,
              status = CASE WHEN seats_sold + ?2 >= capacity THEN 'soldout' ELSE status END,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id = ?1
          AND status = 'open'
          AND seats_sold + ?2 <= capacity`,
    )
    .bind(sessionId, qty)
    .run();
  return res.meta.changes === 1;
}

/** Give `qty` seats back (payment failed, order cancelled, or refunded). */
export async function releaseSeats(db, sessionId, qty) {
  if (!sessionId) return;
  await db
    .prepare(
      `UPDATE booking_sessions
          SET seats_sold = MAX(0, seats_sold - ?2),
              status = CASE
                         WHEN status = 'soldout' AND (seats_sold - ?2) < capacity THEN 'open'
                         ELSE status
                       END,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id = ?1`,
    )
    .bind(sessionId, qty)
    .run();
}
