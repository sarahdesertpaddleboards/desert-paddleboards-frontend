/**
 * Bookings, from wherever they are taken.
 *
 *   FareHarbor (today): the public feed says which sessions exist, how many
 *     places are still open and whether anyone has booked. Names and exact
 *     head counts are only in FareHarbor's own dashboard.
 *   Our own checkout (after the switch): the booking tables in this database.
 *     They arrive with the booking-engine branch; until then nativeSessions()
 *     returns null and the tools say so. No change needed here on switch day.
 */
const ORG_ID = "dpb";
const FH = "https://fareharbor.com/api/v1/companies/desertpaddleboards";
const MAX_LOOKUPS = 25;

export async function hasNativeBookings(db) {
  const row = await db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('booking_sessions','orders','payments','products')").first();
  return row.n === 4;
}

/** The website's own list of upcoming FareHarbor sessions. */
export async function fetchFeed(t) {
  try {
    const res = await fetch(new URL("/experiences/upcoming", t.origin), { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    const data = res.ok ? await res.json() : null;
    const sessions = Array.isArray(data?.sessions) ? data.sessions : [];
    return { ok: Boolean(data && !data.error && sessions.length), sessions };
  } catch {
    return { ok: false, sessions: [] };
  }
}

/** Open places on each session (adds placesOpen, hasBookings; null when FareHarbor doesn't answer). */
export async function fareharborPlaces(sessions) {
  return Promise.all(
    sessions.map(async (s, i) => {
      if (i >= MAX_LOOKUPS || !s.availabilityPk) return { ...s, placesOpen: null };
      try {
        const res = await fetch(`${FH}/items/${s.itemId}/availabilities/${s.availabilityPk}/`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000), cf: { cacheTtl: 300 } });
        const av = res.ok ? (await res.json()).availability : null;
        return { ...s, placesOpen: av?.is_sold_out ? 0 : av?.bookable_capacity ?? null, hasBookings: av?.has_customers ?? null };
      } catch {
        return { ...s, placesOpen: null };
      }
    }),
  );
}

/** Upcoming sessions sold through our own checkout, or null if it isn't there yet. */
export async function nativeSessions(db, { until, from } = {}) {
  if (!(await hasNativeBookings(db))) return null;
  const { results } = await db
    .prepare(
      `SELECT s.id, s.start_at, s.end_at, s.capacity, s.status, s.staff_event_id, p.title, p.venue_key,
         (SELECT COALESCE(SUM(o.qty - o.refunded_qty), 0) FROM orders o WHERE o.session_id = s.id AND o.status IN ('paid','partially_refunded')) AS booked,
         (SELECT COUNT(*) FROM orders o WHERE o.session_id = s.id AND o.status IN ('paid','partially_refunded')) AS orders,
         (SELECT COUNT(*) FROM orders o WHERE o.session_id = s.id AND o.status IN ('paid','partially_refunded') AND datetime(o.created_at) > datetime('now','-7 days')) AS new_orders,
         (SELECT COALESCE(SUM(CASE pa.kind WHEN 'charge' THEN pa.amount_cents ELSE -pa.amount_cents END), 0)
            FROM payments pa JOIN orders o ON o.id = pa.order_id WHERE o.session_id = s.id AND lower(pa.status) IN ('completed','pending')) AS taken_cents
       FROM booking_sessions s JOIN products p ON p.id = s.product_id
       WHERE s.org_id = ?1 AND datetime(s.start_at) > datetime(COALESCE(?2, 'now')) AND (?3 IS NULL OR datetime(s.start_at) <= datetime(?3))
       ORDER BY s.start_at LIMIT 200`,
    )
    .bind(ORG_ID, from ?? null, until ?? null)
    .all();
  return results;
}

/** Sessions coming up within 10 days that are under a third full. */
export const isQuiet = (s, now = Date.now()) => s.status === "open" && s.capacity > 0 && s.booked / s.capacity < 1 / 3 && Date.parse(s.start_at) - now < 10 * 86_400_000;

export function nativeSummary(sessions) {
  if (!sessions.length) return null;
  const live = sessions.filter((s) => s.status !== "cancelled");
  return {
    sessions_on_sale: live.filter((s) => s.status === "open").length,
    booked: live.reduce((n, s) => n + s.booked, 0),
    places: live.reduce((n, s) => n + s.capacity, 0),
    new_orders_last_7_days: live.reduce((n, s) => n + s.new_orders, 0),
    quiet_and_soon: live.filter((s) => isQuiet(s)).length,
    details: "bookings_overview",
  };
}
