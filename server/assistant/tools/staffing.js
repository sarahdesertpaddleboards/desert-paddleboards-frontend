/** Events and people: schedule, applicants, confirming, cancelling, the roster, venues. */
import * as z from "zod/v4";
import { onRequestGet as getEvent, onRequestDelete as deleteEvent, onRequestPatch as patchEvent } from "../../../functions/staff-api/admin/events/[id].js";
import { onRequestPost as createEvent } from "../../../functions/staff-api/admin/events/index.js";
import { onRequestPost as cancelEvent } from "../../../functions/staff-api/admin/events/[id]/cancel.js";
import { onRequestPost as confirmPerson } from "../../../functions/staff-api/admin/events/[id]/confirm.js";
import { onRequestPost as declinePerson } from "../../../functions/staff-api/admin/events/[id]/decline.js";
import { onRequestGet as getMessages } from "../../../functions/staff-api/admin/events/[id]/messages.js";
import { onRequestPatch as patchStaff } from "../../../functions/staff-api/admin/staff/[id].js";
import { onRequestPost as inviteStaff } from "../../../functions/staff-api/admin/staff/index.js";
import { onRequestGet as getSync, onRequestPost as runSync } from "../../../functions/staff-api/admin/sync.js";
import { onRequestGet as getReminders, onRequestPost as setReminders } from "../../../functions/staff-api/admin/reminders.js";
import { onRequestGet as getVenues, onRequestPost as addVenue } from "../../../functions/staff-api/admin/venues/index.js";
import { onRequestPatch as patchVenue } from "../../../functions/staff-api/admin/venues/[id].js";
import { HttpError, normalizeEmail } from "../../staff/http.js";
import { SKILLS, parseSkills, withRoles } from "../../staff/roles.js";
import { EVENT_WITH_COUNTS, parsePayCents, toArizonaIso, toPublicEvent } from "../../staff/shifts.js";
import { loadTemplates, matchTemplate } from "../../staff/templates.js";
import { venueKey } from "../../staff/venues.js";
import {
  callApi, compact, day, eventName, findPerson, gate, loadPeople, money, openSpots, personName, resolveEventIds, roleLabel, shortId, when,
} from "../shared.js";

const eventId = z.string().describe("Event id from list_events or briefing");
const person = z.string().describe("Name, email or staff id");
const role = z.enum(["lead", "teacher", "artist", "general"]);
const approval = z.string().optional().describe("Only after the person said yes to the preview");
const start = z.string().describe("Arizona time, YYYY-MM-DDTHH:MM");
const roles = z
  .object({ lead: z.number().int().min(0), teacher: z.number().int().min(0), artist: z.number().int().min(0), general: z.number().int().min(0) })
  .partial()
  .describe("How many of each are needed; general = event staff");

const HOUR = 3_600_000;
// Free Cloudflare plan: about 50 database queries per call, so people are handled a few at a time.
const MAX_PEOPLE = 3;

function row(ev) {
  return compact({
    id: shortId(ev.id),
    event: eventName(ev),
    when: when(ev.startAt, ev.endAt),
    city: ev.city,
    staff: `${ev.confirmedCount}/${ev.staffNeeded}`,
    still_needs: ev.status === "cancelled" ? null : openSpots(ev),
    waiting_for_answer: ev.appliedCount || null,
    status: ev.status === "open" ? null : ev.status,
    off_calendar: ev.offCalendar,
  });
}

async function loadEvents(db, ids) {
  const { results } = await db
    .prepare(`${EVENT_WITH_COUNTS} WHERE e.id IN (SELECT value FROM json_each(?1))`)
    .bind(JSON.stringify(ids))
    .all();
  await withRoles(db, results);
  return new Map(results.map((r) => [r.id, toPublicEvent(r)]));
}

const rolesList = (obj) => Object.entries(obj).filter(([, n]) => n > 0).map(([r, needed]) => ({ role: r, needed }));

// ---------------------------------------------------------------------------

/** Look up everything a confirm or remove preview needs, in a handful of queries. */
async function loadPlan(t, items) {
  const ids = await resolveEventIds(t.db, items.map((i) => i.event_id));
  const people = await loadPeople(t.db);
  const events = await loadEvents(t.db, ids);
  const { results: apps } = await t.db
    .prepare(
      `SELECT a.id, a.event_id, a.staff_id, a.status, a.role, a.trailer, a.pay_cents, a.paid_at, e.title, e.start_at, e.status AS event_status
         FROM applications a JOIN events e ON e.id = a.event_id
        WHERE a.event_id IN (SELECT value FROM json_each(?1))
           OR (a.status = 'confirmed' AND e.status != 'cancelled' AND datetime(e.start_at) > datetime('now', '-1 day'))`,
    )
    .bind(JSON.stringify(ids))
    .all();
  return { ids, people, events, apps };
}

async function planConfirm(t, items) {
  const { ids, people, events, apps } = await loadPlan(t, items);
  // Spots used up by earlier people in the same request.
  const taken = new Map();
  const seen = new Set();
  let weight = 0;
  const plans = items.map((item, i) => {
    const ev = events.get(ids[i]);
    const p = findPerson(people, item.person, { optional: true });
    const email = p ? null : normalizeEmail(item.person);
    if (!p && !email) throw new HttpError(404, "not_found", `Nobody called "${item.person}" on the staff list. To add someone new, use their email address.`);
    const who = p ? personName(p) : item.name || email;
    const label = `${who}, ${eventName(ev)} (${day(ev.startAt)})`;
    const stop = (msg) => new HttpError(409, "cannot_confirm", `${label}: ${msg}`);

    const key = `${ev.id}|${p?.id ?? email}`;
    if (seen.has(key)) throw stop("listed twice.");
    seen.add(key);
    if (ev.status === "cancelled") throw stop("this event is cancelled.");
    if (p?.status === "inactive") throw stop("this person is deactivated.");
    const app = p && apps.find((a) => a.event_id === ev.id && a.staff_id === p.id);
    const already = app?.status === "confirmed" ? app : null;
    if (already?.paid_at) throw stop("already marked paid for this event, so role and pay can't change.");
    const payCents = parsePayCents(item.pay, { required: true });
    const trailer = Boolean(item.trailer);
    if (already && already.role === item.role && Boolean(already.trailer) === trailer && already.pay_cents === payCents) {
      throw stop(`already confirmed as ${roleLabel(already.role)} at ${money(already.pay_cents)}.`);
    }

    const slot = ev.roles.find((r) => r.role === item.role);
    if (!slot) throw stop(`this event has no ${roleLabel(item.role)} spot. It has: ${ev.roles.map((r) => roleLabel(r.role)).join(", ")}.`);
    const slotKey = `${ev.id}|${item.role}`;
    const used = slot.confirmed + (taken.get(slotKey) ?? 0) - (already?.role === item.role ? 1 : 0);
    if (used >= slot.needed) throw stop(`every ${roleLabel(item.role)} spot is filled. Use update_event to add one.`);
    taken.set(slotKey, (taken.get(slotKey) ?? 0) + 1);
    if (trailer) {
      const tKey = `${ev.id}|trailer`;
      const drivers = ev.trailerConfirmed + (taken.get(tKey) ?? 0) - (already?.trailer ? 1 : 0);
      if (drivers >= ev.trailerNeeded) throw stop(ev.trailerNeeded ? "someone is already driving the trailer." : "this event doesn't need a trailer driver.");
      taken.set(tKey, (taken.get(tKey) ?? 0) + 1);
    }

    const warnings = [];
    if (Date.parse(ev.startAt) < Date.now()) warnings.push("This event has already started or finished.");
    if (ev.offCalendar) warnings.push("This session is no longer on the public calendar.");
    if (p && !app) warnings.push(`${who} didn't put their name down for this one.`);
    if (app?.status === "withdrawn") warnings.push(`${who} withdrew from this event.`);
    if (app?.status === "declined") warnings.push(`${who} was turned down or taken off this event before.`);
    if (p) {
      const skills = parseSkills(p.skills);
      const need = [item.role, trailer && "trailer"].filter(Boolean).filter((s) => s !== "general" && !skills.includes(s));
      if (need.length) warnings.push(`Not on their skills list: ${need.map((s) => (s === "trailer" ? "trailer" : roleLabel(s))).join(", ")}.`);
      const clash = apps.filter((a) => a.staff_id === p.id && a.event_id !== ev.id && a.status === "confirmed" && a.event_status !== "cancelled" && Math.abs(Date.parse(a.start_at) - Date.parse(ev.startAt)) < 4 * HOUR);
      for (const c of clash) warnings.push(`Also confirmed for ${c.title}, ${when(c.start_at)}.`);
    }
    weight += already ? 2 : 1;
    return {
      ev, already, payCents, trailer, role: item.role, name: item.name, who, email,
      staffId: p?.id ?? null,
      show: compact({
        person: who,
        event: eventName(ev),
        when: when(ev.startAt, ev.endAt),
        role: roleLabel(item.role) + (trailer ? " + trailer driver" : ""),
        pay: money(payCents),
        replaces: already ? `${roleLabel(already.role)} at ${money(already.pay_cents)}` : null,
        new_to_team: !p ? `Will be added to the team and invited at ${email}` : null,
        warnings,
      }),
    };
  });
  if (weight > MAX_PEOPLE) throw new HttpError(400, "too_many", `Up to ${MAX_PEOPLE} people at a time (a change to someone already confirmed counts as two). Split this up.`);
  return plans;
}

// ---------------------------------------------------------------------------

export const staffingTools = [
  {
    name: "list_events",
    title: "List events",
    kind: "read",
    description: "Staff schedule: who is needed and how many are waiting for an answer. For an overall picture use briefing.",
    input: z.object({
      from: z.string().optional().describe("YYYY-MM-DD, default today"),
      to: z.string().optional().describe("YYYY-MM-DD, default 60 days after from"),
      search: z.string().optional().describe("Word in title, venue, city or a confirmed/waiting person's name"),
      only: z.enum(["short_of_people", "waiting_for_answer", "fully_staffed", "cancelled"]).optional(),
    }),
    async run(t, a) {
      const iso = (d, fallback) => (d ? toArizonaIso(`${d}T00:00`) : fallback);
      const from = iso(a.from, new Date(Date.now() - 3 * HOUR).toISOString());
      if (!from) throw new HttpError(400, "bad_date", "Use YYYY-MM-DD for from.");
      const to = iso(a.to, null);
      if (a.to && !to) throw new HttpError(400, "bad_date", "Use YYYY-MM-DD for to.");
      const until = new Date(to ? Date.parse(to) + 24 * HOUR : Date.parse(from) + 60 * 24 * HOUR).toISOString();
      const q = a.search?.trim().toLowerCase() || null;
      const { results } = await t.db
        .prepare(
          `${EVENT_WITH_COUNTS}
            WHERE datetime(e.start_at) >= datetime(?1) AND datetime(e.start_at) < datetime(?2)
              AND (?3 IS NULL OR instr(lower(e.title || ' ' || COALESCE(e.venue,'') || ' ' || COALESCE(e.city,'')), ?3) > 0
                   OR EXISTS (SELECT 1 FROM applications a JOIN staff s ON s.id = a.staff_id
                               WHERE a.event_id = e.id AND a.status IN ('applied','confirmed') AND instr(lower(COALESCE(s.name, s.email)), ?3) > 0))
            ORDER BY e.start_at LIMIT 300`,
        )
        .bind(from, until, q)
        .all();
      await withRoles(t.db, results);
      const live = (e) => e.status !== "cancelled";
      const keep = {
        short_of_people: (e) => live(e) && openSpots(e).length > 0,
        waiting_for_answer: (e) => live(e) && e.appliedCount > 0,
        fully_staffed: (e) => live(e) && openSpots(e).length === 0,
        cancelled: (e) => !live(e),
      }[a.only] ?? (() => true);
      const events = results.map(toPublicEvent).filter(keep);
      const LIMIT = 40;
      return { total: events.length, events: events.slice(0, LIMIT).map(row), more: events.length > LIMIT ? "Narrow the dates or search to see the rest." : null };
    },
  },
  {
    name: "get_event",
    title: "Event details",
    kind: "read",
    description: "One event: who is confirmed, who is waiting and what they can do, address, private contact, notes.",
    input: z.object({ event_id: eventId, messages: z.boolean().optional().describe("Also list emails and texts sent about it") }),
    async run(t, a) {
      const [id] = await resolveEventIds(t.db, [a.event_id]);
      const d = await callApi(t, getEvent, { params: { id } });
      const { results: worked } = await t.db
        .prepare(
          `SELECT a.staff_id, COUNT(*) AS n FROM applications a JOIN events e ON e.id = a.event_id
            WHERE a.status = 'confirmed' AND e.status != 'cancelled' AND datetime(e.start_at) < datetime('now')
              AND a.staff_id IN (SELECT staff_id FROM applications WHERE event_id = ?1) GROUP BY a.staff_id`,
        )
        .bind(id)
        .all();
      const count = new Map(worked.map((w) => [w.staff_id, w.n]));
      const of = (status) => d.applications.filter((x) => x.status === status);
      const out = {
        ...row(d.event),
        needed: d.event.roles.map((r) => `${r.needed} ${roleLabel(r.role)}`).concat(d.event.trailerNeeded ? ["Trailer driver"] : []),
        confirmed: of("confirmed").map((x) => ({
          person: personName(x.staff), role: roleLabel(x.role) + (x.trailer ? " + trailer driver" : ""), pay: money(x.payCents), paid: Boolean(x.paidAt),
        })),
        waiting: of("applied").map((x) => ({
          person: personName(x.staff), wants: roleLabel(x.role), can_do: x.staff.skills, events_worked: count.get(x.staffId) ?? 0, note: x.staffNote, since: day(x.appliedAt),
        })),
        turned_down_or_withdrew: d.applications.filter((x) => ["declined", "withdrawn"].includes(x.status)).map((x) => `${personName(x.staff)} (${x.status})`),
        address: d.contact.address,
        private_contact: [d.contact.contactName, d.contact.contactPhone].filter(Boolean).join(" "),
        notes_to_staff: d.event.notes,
      };
      if (a.messages) {
        const names = new Map(d.applications.map((x) => [x.staffId, personName(x.staff)]));
        const m = await callApi(t, getMessages, { params: { id } });
        out.messages = m.messages.map((x) => ({ to: names.get(x.staffId) ?? "someone no longer on it", what: x.kind, by: x.channel, status: x.status, problem: x.error, when: when(x.createdAt) }));
      }
      return compact(out);
    },
  },
  {
    name: "create_event",
    title: "Create a staff event",
    kind: "write",
    description: "Post an event for staff to sign up to (private or off-calendar events; public sessions appear by themselves). Not a bookable session, and it sends no messages.",
    input: z.object({
      title: z.string(), start, end: start.optional(), venue: z.string().optional(), city: z.string().optional(),
      address: z.string().optional().describe("Staff see this"),
      roles: roles.optional(), trailer: z.boolean().optional().describe("Needs a trailer driver"),
      notes: z.string().optional().describe("Every staff member can read this"),
      contact_name: z.string().optional().describe("Private on-site contact"), contact_phone: z.string().optional(),
    }),
    async run(t, a) {
      if (toArizonaIso(a.start) && Date.parse(toArizonaIso(a.start)) < Date.now()) throw new HttpError(400, "past", `${when(toArizonaIso(a.start))} is in the past. Check the date.`);
      const tpl = matchTemplate(await loadTemplates(t.db), a.title, a.venue);
      const list = a.roles ? rolesList(a.roles) : tpl?.roles?.length ? tpl.roles : [{ role: "general", needed: 1 }];
      const { event } = await callApi(t, createEvent, {
        method: "POST",
        body: {
          title: a.title, startAt: a.start, endAt: a.end, venue: a.venue, city: a.city, address: a.address, notes: a.notes,
          contactName: a.contact_name, contactPhone: a.contact_phone, roles: list, trailerNeeded: a.trailer ?? (a.roles ? 0 : tpl?.trailerNeeded ?? 0),
        },
      });
      t.log(`Created ${eventName(event)}, ${day(event.startAt)}`);
      return { created: row(event), usual_roles_used: !a.roles || undefined };
    },
  },
  {
    name: "update_event",
    title: "Change an event",
    kind: "approve",
    description: "Change an event's details, how many people it needs, or reopen it. Staff are never told automatically. Asks first if confirmed people are affected by a new time or place.",
    input: z.object({
      event_id: eventId, title: z.string().optional(), start: start.optional(), end: start.optional(), venue: z.string().optional(), city: z.string().optional(),
      address: z.string().optional(), notes: z.string().optional(), roles: roles.optional().describe("Only the roles to change; 0 removes one"),
      trailer: z.boolean().optional(), contact_name: z.string().optional(), contact_phone: z.string().optional(),
      status: z.enum(["open", "completed"]).optional(), approval_code: approval,
    }),
    async run(t, a) {
      const [id] = await resolveEventIds(t.db, [a.event_id]);
      const before = (await loadEvents(t.db, [id])).get(id);
      const body = { title: a.title, startAt: a.start, endAt: a.end, venue: a.venue, city: a.city, address: a.address, notes: a.notes, contactName: a.contact_name, contactPhone: a.contact_phone, trailerNeeded: a.trailer, status: a.status };
      if (a.start) {
        const next = toArizonaIso(a.start);
        if (!next) throw new HttpError(400, "bad_date", "Use YYYY-MM-DDTHH:MM for start.");
        // Moving the start keeps the event the same length unless a new end is given.
        if (!a.end && before.endAt) body.endAt = new Date(Date.parse(next) + Date.parse(before.endAt) - Date.parse(before.startAt)).toISOString();
      }
      if (a.roles) body.roles = rolesList({ ...Object.fromEntries(before.roles.map((r) => [r.role, r.needed])), ...a.roles });
      const moved = a.start || a.end || a.venue !== undefined || a.address !== undefined;
      const upcoming = Date.parse(before.startAt) > Date.now();
      if (moved && before.confirmedCount && upcoming) {
        const ask = await gate(t, "update_event", a, {
          event: eventName(before), now: when(before.startAt, before.endAt),
          change_to: compact({ when: a.start || a.end ? when(body.startAt ? toArizonaIso(body.startAt) : before.startAt, body.endAt ? toArizonaIso(body.endAt) : before.endAt) : null, venue: a.venue, address: a.address }),
          warning: `${before.confirmedCount} confirmed ${before.confirmedCount === 1 ? "person is" : "people are"} NOT told automatically. Someone needs to message them.`,
        }, { start: before.startAt, confirmed: before.confirmedCount });
        if (ask) return ask;
      }
      const d = await callApi(t, patchEvent, { method: "PATCH", params: { id }, body });
      t.log(`Changed ${eventName(d.event)}, ${day(d.event.startAt)}`);
      return compact({
        updated: row(d.event),
        tell_them: moved && upcoming ? d.applications.filter((x) => x.status === "confirmed").map((x) => personName(x.staff)) : null,
        reminder: moved && upcoming && before.confirmedCount ? "These people have not been told about the change." : null,
      });
    },
  },
  {
    name: "cancel_event",
    title: "Cancel an event",
    kind: "approve",
    description: "Cancel an event and tell everyone confirmed. Doesn't touch FareHarbor or customers. Asks first.",
    input: z.object({
      event_id: eventId, tell_staff: z.boolean().optional().describe("Default true"), note: z.string().max(500).optional().describe("Added to the message staff get"),
      delete: z.boolean().optional().describe("Remove it completely; only works if nobody is on it"), approval_code: approval,
    }),
    async run(t, a) {
      const [id] = await resolveEventIds(t.db, [a.event_id]);
      const d = await callApi(t, getEvent, { params: { id } });
      const confirmed = d.applications.filter((x) => x.status === "confirmed").map((x) => personName(x.staff));
      if (a.delete && (confirmed.length || d.event.appliedCount)) throw new HttpError(409, "has_people", "People have applied or are confirmed, so it can't be deleted. Cancel it instead.");
      const tell = a.tell_staff !== false && Date.parse(d.event.startAt) > Date.now();
      const ask = await gate(t, "cancel_event", a, compact({
        action: a.delete ? "Delete completely" : "Cancel", event: eventName(d.event), when: when(d.event.startAt, d.event.endAt),
        will_be_told: tell ? confirmed : [], not_told: tell ? [] : confirmed, note: a.note,
        still_on_public_calendar: d.event.source !== "manual" && !d.event.offCalendar ? "Yes. Customers can still book until it's removed there." : null,
      }), { confirmed });
      if (ask) return ask;
      if (a.delete) {
        await callApi(t, deleteEvent, { method: "DELETE", params: { id } });
        t.log(`Deleted ${eventName(d.event)}, ${day(d.event.startAt)}`);
        return { deleted: eventName(d.event) };
      }
      const r = await callApi(t, cancelEvent, { method: "POST", params: { id }, body: { notify: a.tell_staff !== false, note: a.note } });
      t.log(`Cancelled ${eventName(d.event)}, ${day(d.event.startAt)}`);
      return compact({ cancelled: eventName(d.event), told: r.notified, could_not_reach: r.failed, already_told: r.skipped || null });
    },
  },
  {
    name: "confirm_staff",
    title: "Confirm people",
    kind: "approve",
    description: `Put up to ${MAX_PEOPLE} people on events. Emails each one at once (and texts those who opted in). Also changes role or pay for someone already confirmed, or adds someone new by email. Pay must come from the person asking: never guess or reuse it. Asks first.`,
    input: z.object({
      people: z.array(z.object({
        event_id: eventId, person, role, pay: z.number().min(0).max(5000).describe("Dollars, total for this event including any trailer driving"),
        trailer: z.boolean().optional().describe("Also drives the trailer"), name: z.string().optional().describe("For someone new, with their email as person"),
      })).min(1).max(MAX_PEOPLE),
      approval_code: approval,
    }),
    async run(t, a) {
      const plans = await planConfirm(t, a.people);
      const state = plans.map((p) => [p.ev.id, p.staffId ?? p.email, p.already?.pay_cents ?? null, p.show.warnings ?? []]);
      const ask = await gate(t, "confirm_staff", a, { will_confirm_and_message: plans.map((p) => p.show) }, state);
      if (ask) return ask;
      const results = [];
      for (const p of plans) {
        const params = { id: p.ev.id };
        let removed = false;
        try {
          if (p.already) {
            await callApi(t, declinePerson, { method: "POST", params, body: { staffId: p.staffId, notify: false } });
            removed = true;
          }
          const r = await callApi(t, confirmPerson, {
            method: "POST", params,
            body: { staffId: p.staffId ?? undefined, email: p.email ?? undefined, name: p.name, role: p.role, pay: p.payCents / 100, trailer: p.trailer },
          });
          t.log(`Confirmed ${p.who} for ${eventName(p.ev)}, ${day(p.ev.startAt)}`);
          results.push(compact({
            person: p.who, event: `${eventName(p.ev)}, ${day(p.ev.startAt)}`, confirmed: true, emailed: r.emailed, texted: r.texted,
            email_problem: r.localMode ? "Local test: nothing sent" : r.emailError,
          }));
        } catch (err) {
          if (!(err instanceof HttpError)) console.error("assistant confirm failed", String(err));
          results.push({
            person: p.who, event: `${eventName(p.ev)}, ${day(p.ev.startAt)}`, failed: err instanceof HttpError ? err.message : "Something went wrong.",
            ...(removed ? { important: "They were taken off to change the details and are NOT confirmed now. Confirm them again." } : {}),
          });
        }
      }
      return { results };
    },
  },
  {
    name: "remove_staff",
    title: "Turn down or take people off",
    kind: "approve",
    description: `Turn down someone waiting (they are not told) or take a confirmed person off an event (told unless tell_them is false). Up to ${MAX_PEOPLE}. Asks first if anyone confirmed is included.`,
    input: z.object({
      people: z.array(z.object({ event_id: eventId, person })).min(1).max(MAX_PEOPLE),
      tell_them: z.boolean().optional().describe("Default true; only applies to confirmed people"), approval_code: approval,
    }),
    async run(t, a) {
      const { ids, people, events, apps } = await loadPlan(t, a.people);
      const plans = a.people.map((item, i) => {
        const p = findPerson(people, item.person);
        const ev = events.get(ids[i]);
        const app = apps.find((x) => x.event_id === ev.id && x.staff_id === p.id);
        if (!app || !["applied", "confirmed"].includes(app.status)) throw new HttpError(404, "not_on_event", `${personName(p)} isn't on ${eventName(ev)} (${day(ev.startAt)}).`);
        if (app.paid_at) throw new HttpError(409, "paid", `${personName(p)} is already marked paid for ${eventName(ev)}.`);
        return { p, ev, confirmed: app.status === "confirmed" };
      });
      if (plans.some((x) => x.confirmed)) {
        const ask = await gate(t, "remove_staff", a, {
          people: plans.map((x) => ({
            person: personName(x.p), event: eventName(x.ev), when: when(x.ev.startAt),
            what: x.confirmed ? `Take off (confirmed). ${a.tell_them !== false ? "They will be told." : "They will NOT be told."}` : "Turn down. They are not told.",
          })),
        }, plans.map((x) => [x.ev.id, x.p.id, x.confirmed]));
        if (ask) return ask;
      }
      const results = [];
      for (const x of plans) {
        const r = await callApi(t, declinePerson, { method: "POST", params: { id: x.ev.id }, body: { staffId: x.p.id, notify: a.tell_them !== false } });
        t.log(`${x.confirmed ? "Took off" : "Turned down"} ${personName(x.p)}: ${eventName(x.ev)}, ${day(x.ev.startAt)}`);
        results.push(compact({ person: personName(x.p), event: eventName(x.ev), done: x.confirmed ? "taken off" : "turned down", told: r.notified, still_needs: openSpots(r.event) }));
      }
      return { results };
    },
  },
  {
    name: "list_staff",
    title: "List staff",
    kind: "read",
    description: "The team: skills, events worked, upcoming events.",
    input: z.object({
      search: z.string().optional(), skill: z.enum(SKILLS).optional(),
      contact_details: z.boolean().optional().describe("Include phone and email; only when asked for"), include_inactive: z.boolean().optional(),
    }),
    async run(t, a) {
      const { results } = await t.db
        .prepare(
          `SELECT s.*,
             (SELECT COUNT(*) FROM applications a JOIN events e ON e.id = a.event_id WHERE a.staff_id = s.id AND a.status = 'confirmed' AND e.status != 'cancelled' AND datetime(e.start_at) < datetime('now')) AS worked,
             (SELECT COUNT(*) FROM applications a JOIN events e ON e.id = a.event_id WHERE a.staff_id = s.id AND a.status = 'confirmed' AND e.status != 'cancelled' AND datetime(e.start_at) >= datetime('now')) AS upcoming
           FROM staff s ORDER BY LOWER(COALESCE(s.name, s.email))`,
        )
        .all();
      const q = a.search?.trim().toLowerCase();
      const list = results.filter((p) =>
        (a.include_inactive || p.status !== "inactive") && (!q || `${p.name ?? ""} ${p.email}`.toLowerCase().includes(q)) && (!a.skill || parseSkills(p.skills).includes(a.skill)));
      return {
        total: list.length,
        staff: list.map((p) => compact({
          person: personName(p), id: shortId(p.id), can_do: parseSkills(p.skills), worked: p.worked, upcoming: p.upcoming,
          status: p.status === "active" ? null : p.status === "invited" ? "invited, never signed in" : p.status,
          admin: p.role === "admin", gets_texts: Boolean(p.sms_opt_in), notes: p.notes,
          ...(a.contact_details ? { phone: p.phone, email: p.email } : {}),
        })),
      };
    },
  },
  {
    name: "save_staff",
    title: "Add or edit a staff member",
    kind: "approve",
    description: "Invite someone new (emails them) or edit a person's name, phone, skills, private notes, or active status. Asks first when it emails or deactivates. Admin rights and payout details are only changed on the website.",
    input: z.object({
      person: z.string().optional().describe("Existing person; leave out for someone new"), email: z.string().optional().describe("For someone new"),
      name: z.string().optional(), phone: z.string().optional(), skills: z.array(z.enum(SKILLS)).optional(), notes: z.string().optional().describe("Only admins see this"),
      active: z.boolean().optional(), approval_code: approval,
    }),
    async run(t, a) {
      const people = await loadPeople(t.db);
      if (!a.person) {
        const email = normalizeEmail(a.email);
        if (!email) throw new HttpError(400, "invalid_email", "Someone new needs a valid email address.");
        const existing = people.find((p) => p.email === email);
        if (existing?.status === "active") throw new HttpError(409, "exists", `${personName(existing)} is already on the team.`);
        const ask = await gate(t, "save_staff", a, compact({ action: existing ? "Invite again" : "Add to the team and email an invite", name: a.name ?? existing?.name, email }), { id: existing?.id });
        if (ask) return ask;
        const r = await callApi(t, inviteStaff, { method: "POST", body: { email, name: a.name } });
        const extra = { phone: a.phone, skills: a.skills, notes: a.notes };
        if (Object.values(extra).some((v) => v !== undefined)) await callApi(t, patchStaff, { method: "PATCH", params: { id: r.staff.id }, body: extra });
        t.log(`Invited ${a.name || "a new staff member"}`);
        return compact({ invited: a.name || email, emailed: r.emailed, email_problem: r.emailError });
      }
      const p = findPerson(people, a.person);
      if (p.role === "admin" && p.id !== t.staff.id && a.active === false) throw new HttpError(403, "admin", "Admins can only be deactivated on the website.");
      if (a.active === false) {
        const { c } = await t.db
          .prepare("SELECT COUNT(*) AS c FROM applications a JOIN events e ON e.id = a.event_id WHERE a.staff_id = ?1 AND a.status = 'confirmed' AND e.status != 'cancelled' AND datetime(e.start_at) > datetime('now')")
          .bind(p.id).first();
        const ask = await gate(t, "save_staff", a, compact({ action: "Deactivate: signs them out and stops new sign-ups. History stays.", person: personName(p), warning: c ? `Still confirmed for ${c} upcoming event${c === 1 ? "" : "s"}.` : null }), { id: p.id, c });
        if (ask) return ask;
      }
      const r = await callApi(t, patchStaff, {
        method: "PATCH", params: { id: p.id },
        body: { name: a.name, phone: a.phone, skills: a.skills, notes: a.notes, status: a.active === undefined ? undefined : a.active ? "active" : "inactive" },
      });
      t.log(`Edited ${personName(p)}'s profile`);
      return compact({ saved: personName(r.staff), can_do: r.staff.skills, status: r.staff.status });
    },
  },
  {
    name: "venues",
    title: "Venues",
    kind: "read",
    description: "Venue directory: address, private on-site contact, and venues on the schedule with no details yet.",
    input: z.object({ search: z.string().optional() }),
    async run(t, a) {
      const d = await callApi(t, getVenues);
      const q = a.search?.trim().toLowerCase();
      return compact({
        venues: d.venues.filter((v) => !q || v.name.toLowerCase().includes(q)).map((v) => ({
          name: v.name, address: v.address, private_contact: [v.contactName, v.contactPhone].filter(Boolean).join(" "), notes: v.notes, upcoming_events: v.shiftCount,
        })),
        missing_details: q ? null : d.missing.map((m) => `${m.name} (${m.shiftCount} events)`),
      });
    },
  },
  {
    name: "save_venue",
    title: "Add or edit a venue",
    kind: "write",
    description: "Add a venue or update one with the same name. Staff see the address; the contact stays private.",
    input: z.object({ name: z.string().describe("Exactly as on the calendar"), new_name: z.string().optional(), address: z.string().optional(), contact_name: z.string().optional(), contact_phone: z.string().optional(), notes: z.string().optional() }),
    async run(t, a) {
      const existing = await t.db.prepare("SELECT id FROM venues WHERE name_key = ?1").bind(venueKey(a.name)).first();
      const body = { name: a.new_name ?? (existing ? undefined : a.name), address: a.address, contactName: a.contact_name, contactPhone: a.contact_phone, notes: a.notes };
      const { venue } = existing
        ? await callApi(t, patchVenue, { method: "PATCH", params: { id: existing.id }, body })
        : await callApi(t, addVenue, { method: "POST", body });
      t.log(`Saved venue ${venue.name}`);
      return { [existing ? "updated" : "added"]: venue.name };
    },
  },
  {
    name: "staff_tool_settings",
    title: "Reminders and calendar sync",
    kind: "approve",
    description: "Check or run the calendar sync that posts public sessions as staff events, and check, pause or resume day-before reminders. Pausing asks first.",
    input: z.object({ action: z.enum(["status", "sync_calendar_now", "pause_reminders", "resume_reminders"]), approval_code: approval }),
    async run(t, a) {
      if (a.action === "sync_calendar_now") {
        const { state } = await callApi(t, runSync, { method: "POST" });
        t.log("Synced the calendar");
        return { ok: state.ok, new_events: state.created, moved: state.moved, no_longer_on_calendar: state.missing, fareharbor_answered: state.fareharborOk };
      }
      if (a.action === "pause_reminders") {
        const ask = await gate(t, "staff_tool_settings", a, { action: "Pause day-before reminders for everyone until they're switched back on" });
        if (ask) return ask;
      }
      if (a.action !== "status") {
        await callApi(t, setReminders, { method: "POST", body: { paused: a.action === "pause_reminders" } });
        t.log(a.action === "pause_reminders" ? "Paused reminders" : "Resumed reminders");
      }
      const [r, s] = [await callApi(t, getReminders), await callApi(t, getSync)];
      return { reminders: r.paused ? "PAUSED" : "on", last_calendar_sync: s.state?.finishedAt ? when(s.state.finishedAt) : "never", last_sync_ok: s.state?.ok ?? null };
    },
  },
];
