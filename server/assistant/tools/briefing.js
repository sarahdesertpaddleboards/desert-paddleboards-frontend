/**
 * briefing — "Where are we at with sign-ups? What am I missing? Who needs deciding on?"
 * One call that answers all three, plus what changed since this person last asked.
 */
import * as z from "zod/v4";
import { calendarKey, syncCalendar } from "../../staff/sync.js";
import { nowIso } from "../../staff/http.js";
import { parseSkills, withRoles } from "../../staff/roles.js";
import { EVENT_WITH_COUNTS, toArizonaIso, toPublicEvent } from "../../staff/shifts.js";
import { loadTemplates, matchTemplate } from "../../staff/templates.js";
import { mergeSessions } from "../../../src/lib/merge-sessions.ts";
import { messagesHeld } from "../../staff/email.js";
import { fetchFeed, nativeSessions, nativeSummary } from "../bookings.js";
import { classesWithoutDates } from "../content.js";
import { contentConfigured, readSection } from "../github.js";
import { compact, day, eventName, money, openSpots, personName, roleLabel, shortId, when } from "../shared.js";

const DAY = 86_400_000;
const LIST = 15;

/** Which of an event's open spots could this waiting person fill? */
function fits(ev, app) {
  const pool = app.role === "general" || app.role === "lead" ? ["lead", "general"] : [app.role];
  return ev.roles.some((r) => pool.includes(r.role) && r.needed > r.confirmed);
}

/** Pure: sort upcoming events into what needs a decision, what needs people, and what's fine. */
export function sortEvents(events, apps) {
  const waiting = new Map();
  for (const a of apps) waiting.set(a.event_id, [...(waiting.get(a.event_id) ?? []), a]);
  const out = { decide: [], nobodyWaiting: [], fullButWaiting: [], ready: 0, offCalendar: [] };
  for (const ev of events) {
    const people = waiting.get(ev.id) ?? [];
    const open = openSpots(ev);
    if (ev.offCalendar) out.offCalendar.push(ev);
    if (people.some((a) => fits(ev, a))) out.decide.push({ ev, open, people });
    else if (open.length) out.nobodyWaiting.push({ ev, open, people });
    else if (people.length) out.fullButWaiting.push({ ev, people });
    else out.ready += 1;
  }
  return out;
}

async function changesSince(t) {
  const key = `assistant_briefing:${t.staff.id}`;
  const row = await t.db.prepare("SELECT value FROM staff_settings WHERE key = ?1").bind(key).first();
  const last = row?.value;
  // Asking twice in an hour shouldn't wipe out "what's new".
  if (!last || Date.now() - Date.parse(last) > 3_600_000) {
    await t.db
      .prepare(
        `INSERT INTO staff_settings (key, value, updated_at) VALUES (?1, ?2, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .bind(key, nowIso())
      .run();
  }
  if (!last) return null;
  const { results } = await t.db
    .prepare(
      `SELECT a.status, a.created_at, s.name, s.email, e.title, e.venue, e.start_at
         FROM applications a JOIN staff s ON s.id = a.staff_id JOIN events e ON e.id = a.event_id
        WHERE datetime(e.start_at) > datetime('now') AND e.status != 'cancelled'
          AND ((a.status = 'applied' AND a.created_at > ?1) OR (a.status = 'withdrawn' AND a.updated_at > ?1))
        ORDER BY e.start_at LIMIT 40`,
    )
    .bind(last)
    .all();
  const text = (r) => `${personName(r)}: ${eventName(r)}, ${day(r.start_at)}`;
  return {
    since: when(last),
    new_signups: results.filter((r) => r.status === "applied").map(text),
    withdrew: results.filter((r) => r.status === "withdrawn").map(text),
  };
}

/** Public sessions in the window with no staff event (deleted, skipped by a template, or not synced yet). */
async function missingFromSchedule(t, feed, until) {
  const sessions = mergeSessions(feed.sessions).filter((s) => Date.parse(s.startAt) > Date.now() && Date.parse(s.startAt) <= until);
  const [events, dismissed, templates] = await Promise.all([
    t.db.prepare("SELECT calendar_key, title, start_at FROM events WHERE datetime(start_at) > datetime('now', '-1 day')").all(),
    t.db.prepare("SELECT calendar_key FROM calendar_dismissed").all(),
    loadTemplates(t.db),
  ]);
  const keys = new Set(events.results.map((e) => e.calendar_key).filter(Boolean));
  const byHand = new Set(events.results.map((e) => `${e.title}|${e.start_at}`));
  const gone = new Set(dismissed.results.map((d) => d.calendar_key));
  return sessions
    .filter((s) => !keys.has(calendarKey(s)) && !byHand.has(`${s.title}|${toArizonaIso(s.startAt)}`))
    .map((s) => {
      const tpl = matchTemplate(templates, s.title, s.venue);
      const why = gone.has(calendarKey(s)) ? "deleted from the staff schedule on purpose" : tpl && !tpl.autoPost ? `template "${tpl.name}" is set not to post` : "not synced yet (run sync_calendar_now)";
      return { session: eventName(s), when: when(s.startAt), why };
    });
}

export const briefingTools = [
  {
    name: "briefing",
    title: "Where are we at?",
    kind: "read",
    description:
      "Events and staffing round-up: 'how are sign-ups', 'which events am I missing people for', 'who needs deciding on', 'what's new'. Only one part of a whole-business 'where are we at'. Covers sign-ups, gaps, people waiting for an answer, public sessions missing from the staff schedule, pay owed, website dates and bookings.",
    input: z.object({ days: z.number().int().min(1).max(120).optional().describe("How far ahead, default 30") }),
    async run(t, a) {
      const days = a.days ?? 30;
      const until = Date.now() + days * DAY;
      const feedPromise = fetchFeed(t);
      const { results } = await t.db
        .prepare(`${EVENT_WITH_COUNTS} WHERE datetime(e.start_at) > datetime('now') AND datetime(e.start_at) <= datetime(?1) AND e.status IN ('open','filled') ORDER BY e.start_at LIMIT 300`)
        .bind(new Date(until).toISOString())
        .all();
      await withRoles(t.db, results);
      const events = results.map(toPublicEvent);
      const { results: apps } = await t.db
        .prepare(
          `SELECT a.event_id, a.staff_id, a.role, a.staff_note, a.created_at, s.name, s.email, s.skills
             FROM applications a JOIN staff s ON s.id = a.staff_id
            WHERE a.status = 'applied' AND s.status != 'inactive' AND a.event_id IN (SELECT value FROM json_each(?1)) ORDER BY a.created_at`,
        )
        .bind(JSON.stringify(events.map((e) => e.id)))
        .all();
      const s = sortEvents(events, apps);
      const feed = await feedPromise;
      const [news, missing, owed, website, bookings] = await Promise.all([
        changesSince(t),
        missingFromSchedule(t, feed, until),
        t.db
          .prepare("SELECT COUNT(DISTINCT a.staff_id) AS people, COALESCE(SUM(a.pay_cents),0) AS cents FROM applications a JOIN events e ON e.id = a.event_id WHERE a.status = 'confirmed' AND a.paid_at IS NULL AND e.status != 'cancelled' AND datetime(e.start_at) <= datetime('now')")
          .first(),
        contentConfigured(t.env) ? readSection(t.env, "city_classes").then((c) => classesWithoutDates(c.data)).catch(() => null) : null,
        nativeSessions(t.db, { until: new Date(until).toISOString() }),
      ]);
      t.waitUntil(syncCalendar(t.env, new Request(`${t.origin}/`)));

      const person = (x) => compact({ person: personName(x), wants: roleLabel(x.role), can_do: parseSkills(x.skills), note: x.staff_note, waiting_since: day(x.created_at) });
      const head = (ev) => ({ id: shortId(ev.id), event: eventName(ev), when: when(ev.startAt) });
      const cut = (list) => list.slice(0, LIST);
      const extra = (list) => (list.length > LIST ? `${list.length - LIST} more: use list_events` : null);
      return compact({
        test_site: messagesHeld(t.env) ? "This is the test copy: old practice data, not the real schedule. Emails and texts are held back. Say this first, and don't suggest contacting real people about anything here." : null,
        now: when(nowIso()),
        next_days: days,
        totals: {
          events: events.length,
          fully_staffed: s.ready + s.fullButWaiting.length,
          still_short_of_people: s.decide.length + s.nobodyWaiting.length,
          people_waiting_for_an_answer: new Set(apps.map((x) => x.staff_id)).size,
        },
        whats_new: news,
        needs_your_decision: cut(s.decide).map((x) => ({ ...head(x.ev), still_needs: x.open, waiting: x.people.map(person) })),
        needs_your_decision_more: extra(s.decide),
        short_and_nobody_suitable_waiting: cut(s.nobodyWaiting).map((x) => ({ ...head(x.ev), still_needs: x.open, waiting: x.people.map(person) })),
        short_more: extra(s.nobodyWaiting),
        full_but_people_still_waiting: cut(s.fullButWaiting).map((x) => ({ ...head(x.ev), waiting: x.people.map(personName) })),
        public_sessions_missing_from_staff_schedule: cut(missing),
        gone_from_public_calendar: s.offCalendar.map((ev) => ({ ...head(ev), confirmed_people: ev.confirmedCount })),
        calendar_problem: feed.ok ? null : "FareHarbor's session list didn't answer, so missing sessions can't be ruled out.",
        staff_pay_owed: owed.cents ? `${money(owed.cents)} to ${owed.people} people` : null,
        website_classes_with_no_upcoming_dates: website,
        bookings: bookings ? nativeSummary(bookings) : null,
      });
    },
  },
];

