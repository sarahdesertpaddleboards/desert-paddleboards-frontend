/** Pay records. Bookkeeping only: nothing here can move money. */
import * as z from "zod/v4";
import { onRequestGet as getPay } from "../../../functions/staff-api/admin/pay/index.js";
import { onRequestPost as markPaid } from "../../../functions/staff-api/admin/pay/mark-paid.js";
import { onRequestPost as undoPaid } from "../../../functions/staff-api/admin/pay/undo.js";
import { HttpError } from "../../staff/http.js";
import { callApi, compact, day, eventName, findPerson, gate, loadPeople, money, personName, resolveEventIds, shortId } from "../shared.js";

const sum = (rows) => rows.reduce((n, r) => n + (r.payCents ?? 0), 0);

export function byPerson(rows) {
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.staffId)) map.set(r.staffId, []);
    map.get(r.staffId).push(r);
  }
  return [...map.values()].map((list) => ({ staffId: list[0].staffId, person: personName(list[0].staff), rows: list, total: sum(list) }));
}

const line = (r) => ({ event_id: shortId(r.eventId), event: eventName(r.event), day: day(r.event.startAt), pay: money(r.payCents) });

export const payTools = [
  {
    name: "pay_summary",
    title: "Staff pay",
    kind: "read",
    description: "What staff are owed, what is coming up, and what has been marked paid this year.",
    input: z.object({ person: z.string().optional(), year: z.number().int().optional(), paid_details: z.boolean().optional().describe("List each paid event too") }),
    async run(t, a) {
      const d = await callApi(t, getPay, { path: `/?year=${a.year ?? ""}` });
      const only = a.person ? findPerson(await loadPeople(t.db), a.person).id : null;
      const mine = (rows) => (only ? rows.filter((r) => r.staffId === only) : rows);
      const owed = mine(d.owed);
      const paid = mine(d.paid);
      return compact({
        owed_total: money(sum(owed)),
        owed: byPerson(owed).map((p) => ({ person: p.person, total: money(p.total), pays_by: p.rows[0].staff.payoutMethod ?? "not set", events: p.rows.map(line) })),
        coming_up: only ? null : `${money(d.upcoming.totalCents)} for ${d.upcoming.count} confirmed spots`,
        paid_year: d.year,
        paid_total: money(sum(paid)),
        paid: a.paid_details || only
          ? paid.slice(0, 60).map((r) => ({ person: personName(r.staff), ...line(r), paid_on: day(r.paidAt), note: r.paidNote }))
          : byPerson(paid).map((p) => ({ person: p.person, total: money(p.total) })),
      });
    },
  },
  {
    name: "mark_paid",
    title: "Mark staff pay as sent",
    kind: "approve",
    description: "Record that someone's pay has ALREADY been sent (Venmo, Zelle...) and tell them. Moves no money. Covers everything they are owed unless event_ids are given. undo takes a paid mark back. Asks first.",
    input: z.object({
      person: z.string(), event_ids: z.array(z.string()).max(20).optional(), note: z.string().max(200).optional().describe("They see it, e.g. Venmo Jan 4"),
      tell_them: z.boolean().optional().describe("Default true"), undo: z.boolean().optional().describe("Needs event_ids"), approval_code: z.string().optional().describe("Only after the person said yes to the preview"),
    }),
    async run(t, a) {
      const p = findPerson(await loadPeople(t.db), a.person);
      const d = await callApi(t, getPay);
      if (a.undo && !a.event_ids?.length) throw new HttpError(400, "events_needed", "Say which events to un-mark (event_ids).");
      let rows = (a.undo ? d.paid : d.owed).filter((r) => r.staffId === p.id);
      if (a.event_ids?.length) {
        const ids = await resolveEventIds(t.db, a.event_ids);
        const missing = ids.filter((id) => !rows.some((r) => r.eventId === id));
        if (missing.length) throw new HttpError(409, "not_listed", `${personName(p)} has nothing ${a.undo ? "marked paid this year" : "owed"} for ${missing.map(shortId).join(", ")}.`);
        rows = rows.filter((r) => ids.includes(r.eventId));
      }
      if (!rows.length) throw new HttpError(409, "nothing_owed", `${personName(p)} isn't owed anything.`);
      if (rows.length > 20) throw new HttpError(400, "too_many", "More than 20 events: pick some with event_ids.");
      if (a.undo && rows.length > 5) throw new HttpError(400, "too_many", "Undo up to 5 at a time.");
      const ask = await gate(t, "mark_paid", a, compact({
        action: a.undo ? "Take back the paid mark (any message already sent stays sent)" : "Mark as already paid. This does not send money.",
        person: personName(p), total: money(sum(rows)), events: rows.map(line), note: a.note, will_be_told: !a.undo && a.tell_them !== false,
      }), rows.map((r) => r.id).sort());
      if (ask) return ask;
      if (a.undo) {
        for (const r of rows) await callApi(t, undoPaid, { method: "POST", body: { applicationId: r.id } });
        t.log(`Took back paid mark: ${personName(p)}, ${rows.length} events`);
        return { undone: rows.length, person: personName(p), now_owed_again: money(sum(rows)) };
      }
      const r = await callApi(t, markPaid, { method: "POST", body: { applicationIds: rows.map((x) => x.id), note: a.note, notify: a.tell_them !== false } });
      t.log(`Marked ${personName(p)} paid for ${r.paidCount} events`);
      return compact({ marked_paid: personName(p), events: r.paidCount, total: money(r.totalCents), emailed: r.emailed > 0, texted: r.texted > 0, email_problem: r.emailErrors[0]?.error });
    },
  },
];
