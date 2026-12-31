/**
 * GET  /staff-api/admin/events?scope=upcoming|past — shifts for Sarah's schedule.
 *      Upcoming keeps a shift visible until 3 hours after it starts.
 * POST /staff-api/admin/events — post a shift, by hand or from a calendar session:
 *      { title, startAt, endAt?, venue?, city?, notes?,
 *        roles: [{ role, needed }], trailerNeeded?,
 *        source?: 'manual'|'fareharbor'|'city', fareharborItemId?, fareharborAvailabilityPk? }
 *      (older clients may send staffNeeded instead of roles → general staff)
 *      No pay here: Sarah sets each person's pay when she confirms them.
 */
import { requireAdmin } from "../../../../server/staff/auth.js";
import { HttpError, cleanText, json, newId, readJson } from "../../../../server/staff/http.js";
import { insertRoleStatements, readRolesInput, withRoles } from "../../../../server/staff/roles.js";
import {
  EVENT_WITH_COUNTS,
  getEventWithCounts,
  readEventInput,
  toPublicEvent,
} from "../../../../server/staff/shifts.js";
import { sendDueReminders } from "../../../../server/staff/reminders.js";
import { syncCalendar } from "../../../../server/staff/sync.js";

const CUTOFF = "datetime('now', '-3 hours')";

export async function onRequestGet(context) {
  requireAdmin(context);
  const db = context.env.STAFF_DB;
  const scope = new URL(context.request.url).searchParams.get("scope") === "past" ? "past" : "upcoming";
  if (scope === "upcoming") {
    context.waitUntil(syncCalendar(context.env, context.request));
    context.waitUntil(sendDueReminders(context.env, new URL(context.request.url).origin));
  }
  const sql =
    scope === "past"
      ? `${EVENT_WITH_COUNTS} WHERE datetime(e.start_at) <= ${CUTOFF} ORDER BY e.start_at DESC LIMIT 200`
      : `${EVENT_WITH_COUNTS} WHERE datetime(e.start_at) > ${CUTOFF} ORDER BY e.start_at LIMIT 500`;
  const { results } = await db.prepare(sql).all();
  await withRoles(db, results);
  return json(200, { scope, events: results.map(toPublicEvent) });
}

function optionalInt(raw, field) {
  if (raw == null || raw === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n)) throw new HttpError(400, `invalid_${field}`);
  return n;
}

/**
 * Optional "sell tickets online" payload: { productId, capacity, priceCents? }.
 * Returns the booking_session to create (linked to this event), or null for a
 * private/community shift. priceCents defaults to the product's price; stored on
 * the session so a one-off can be priced differently.
 */
async function readPublish(db, raw) {
  if (!raw || typeof raw !== "object") return null;
  const productId = cleanText(raw.productId, 64);
  if (!productId) return null;
  const product = await db
    .prepare(
      "SELECT id, price_cents FROM products WHERE id = ?1 AND org_id = 'dpb' AND kind = 'ticketed' AND status = 'active'",
    )
    .bind(productId)
    .first();
  if (!product) throw new HttpError(400, "invalid_product", "Pick a venue to sell tickets for.");
  const capacity = Number(raw.capacity);
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 500) {
    throw new HttpError(400, "invalid_capacity", "Capacity should be a whole number from 1 to 500.");
  }
  const priceCents =
    raw.priceCents == null || raw.priceCents === "" ? product.price_cents : Number(raw.priceCents);
  if (!Number.isInteger(priceCents) || priceCents < 0 || priceCents > 1_000_000) {
    throw new HttpError(400, "invalid_price", "Price should be a whole dollar amount.");
  }
  // listed = 1 (default): on the public calendar. 0: link-only (community
  // events that take online bookings but aren't advertised publicly).
  const listed = raw.listed === false || raw.listed === 0 ? 0 : 1;
  return { sessionId: newId("sess"), productId, capacity, priceCents, listed };
}

export async function onRequestPost(context) {
  const admin = requireAdmin(context);
  const db = context.env.STAFF_DB;
  const body = await readJson(context.request);

  const fields = readEventInput(body);
  const roles = readRolesInput(body.roles) ?? [{ role: "general", needed: fields.staff_needed ?? 1 }];
  const source = ["fareharbor", "city"].includes(body.source) ? body.source : "manual";
  const itemId = optionalInt(body.fareharborItemId, "item_id");
  const availabilityPk = optionalInt(body.fareharborAvailabilityPk, "availability_pk");
  const calendarKey = availabilityPk != null ? `fh:${availabilityPk}` : null;

  // One shift per calendar session: the same FareHarbor slot, or the same
  // title at the same time, is already posted.
  const dupe = availabilityPk != null
    ? await db.prepare("SELECT id FROM events WHERE fareharbor_availability_pk = ?1 OR calendar_key = ?2").bind(availabilityPk, calendarKey).first()
    : await db
        .prepare("SELECT id FROM events WHERE title = ?1 AND start_at = ?2 AND status != 'cancelled'")
        .bind(fields.title, fields.start_at)
        .first();
  if (dupe) {
    return json(409, { error: "already_posted", message: "That session is already posted as an event.", id: dupe.id });
  }

  // Optional: also sell this event online (public calendar + checkout). Absent
  // = a private/community shift that only shows on the staff schedule.
  const publish = await readPublish(db, body.publish);

  const id = newId("evt");
  const statements = [
    db
      .prepare(
        `INSERT INTO events (id, title, venue, city, start_at, end_at, source, fareharbor_item_id,
                             fareharbor_availability_pk, staff_needed, notes, created_by,
                             trailer_needed, calendar_key, address, contact_name, contact_phone)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17)`,
      )
      .bind(
        id,
        fields.title,
        fields.venue ?? null,
        fields.city ?? null,
        fields.start_at,
        fields.end_at ?? null,
        source,
        itemId,
        availabilityPk,
        roles.reduce((t, r) => t + r.needed, 0),
        fields.notes ?? null,
        admin.id,
        fields.trailer_needed ?? 0,
        calendarKey,
        fields.address ?? null,
        fields.contact_name ?? null,
        fields.contact_phone ?? null,
      ),
    ...insertRoleStatements(db, id, roles),
  ];
  if (publish) {
    statements.push(
      db
        .prepare(
          `INSERT INTO booking_sessions
             (id, product_id, org_id, start_at, end_at, capacity, seats_sold, price_cents, listed, staff_event_id, status)
           VALUES (?1, ?2, 'dpb', ?3, ?4, ?5, 0, ?6, ?7, ?8, 'open')`,
        )
        .bind(publish.sessionId, publish.productId, fields.start_at, fields.end_at ?? null, publish.capacity, publish.priceCents, publish.listed, id),
    );
  }
  await db.batch(statements);

  return json(201, { event: toPublicEvent(await getEventWithCounts(db, id)) });
}
