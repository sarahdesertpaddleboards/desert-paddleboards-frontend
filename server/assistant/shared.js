/**
 * Helpers shared by the assistant's tools. Tools never re-implement the staff
 * tool's rules: they call the same route handlers the website uses (callApi),
 * as the signed-in admin, and trim the answer down to what a chat needs.
 */
import { HttpError } from "../staff/http.js";
import { TZ, formatMoney } from "../staff/shifts.js";
import { ROLE_LABELS } from "../staff/roles.js";
import { createApproval, useApproval } from "./approvals.js";

/** Run a staff-api route handler in-process as the signed-in admin. */
export async function callApi(t, handler, { method = "GET", path = "/", params = {}, body } = {}) {
  const request = new Request(new URL(path, t.origin), {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await handler({ env: t.env, request, params, data: { staff: t.staff }, waitUntil: t.waitUntil });
  const data = await res.json();
  if (!res.ok) throw new HttpError(res.status, data.error, data.message);
  return data;
}

/**
 * First call (no approval_code): returns the preview to show. Second call with
 * the code: returns null, meaning go ahead. `state` = facts the preview relied on.
 */
export async function gate(t, tool, args, preview, state) {
  if (args.approval_code) {
    await useApproval(t.db, { staffId: t.staff.id, tool, args, state });
    return null;
  }
  return {
    needs_yes: true,
    nothing_done_yet: true,
    preview,
    approval_code: await createApproval(t.db, { staffId: t.staff.id, tool, args, state }),
    next: "Show this preview and ask for a yes. After a yes, call the same tool with the same details plus approval_code.",
  };
}

/** Drop nulls, empty strings, empty lists and falses, to keep answers short. */
export function compact(value) {
  if (Array.isArray(value)) return value.map(compact);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v == null || v === "" || v === false || (Array.isArray(v) && !v.length)) continue;
      out[k] = compact(v);
    }
    return out;
  }
  return value;
}

const fmt = (d, o) => d.toLocaleString("en-US", { timeZone: TZ, ...o });

/** "Sat Jan 9 2027, 5:30 PM" (Arizona), so nobody has to work out weekdays. */
export function when(iso, endIso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const time = (x) => fmt(x, { hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " ");
  const day = `${fmt(d, { weekday: "short" })} ${fmt(d, { month: "short" })} ${fmt(d, { day: "numeric" })} ${fmt(d, { year: "numeric" })}`;
  const end = endIso ? new Date(endIso) : null;
  return `${day}, ${time(d)}${end && !Number.isNaN(end.getTime()) ? `-${time(end)}` : ""}`;
}

export const day = (iso) => when(iso).split(",")[0];
export const money = (cents) => (cents == null ? null : formatMoney(cents));
export const roleLabel = (r) => ROLE_LABELS[r] ?? r;

// Ids are long random strings; 10 characters is plenty to pick one out.
export const shortId = (id) => (/^[a-z]+_[0-9a-f]{24}$/.test(id) ? id.slice(0, 10) : id);

/** Event ids: a full id or the short form. Returns full ids in order. */
export async function resolveEventIds(db, given) {
  const list = given.map((g) => String(g).trim());
  const { results } = await db
    .prepare(
      `SELECT j.value AS given, e.id FROM json_each(?1) j
         LEFT JOIN events e ON e.id = j.value OR (length(j.value) >= 10 AND substr(e.id, 1, length(j.value)) = j.value)`,
    )
    .bind(JSON.stringify([...new Set(list)]))
    .all();
  return list.map((g) => {
    const hits = results.filter((r) => r.given === g && r.id);
    if (!hits.length) throw new HttpError(404, "not_found", `No event with id ${g}. Use list_events to find it.`);
    if (hits.length > 1) throw new HttpError(409, "ambiguous", `More than one event starts with ${g}: ${hits.map((h) => h.id).join(", ")}`);
    return hits[0].id;
  });
}

export async function loadPeople(db) {
  const { results } = await db.prepare("SELECT * FROM staff ORDER BY LOWER(COALESCE(name, email))").all();
  return results;
}

const norm = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** One person by name, first name, email or id. Never guesses between two people. */
export function findPerson(people, given, { optional = false } = {}) {
  const q = norm(given);
  const tests = [
    (p) => p.id === given || shortId(p.id) === given || norm(p.email) === q,
    (p) => norm(p.name) === q,
    (p) => q && norm(p.name).split(" ")[0] === q,
    (p) => q.length >= 3 && norm(p.name).includes(q),
  ];
  for (const test of tests) {
    const hits = people.filter(test);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) {
      const active = hits.filter((p) => p.status !== "inactive");
      if (active.length === 1) return active[0];
      throw new HttpError(409, "ambiguous", `More than one person matches "${given}": ${hits.map((p) => `${p.name || p.email} (${shortId(p.id)})`).join(", ")}. Ask which one.`);
    }
  }
  if (optional) return null;
  throw new HttpError(404, "not_found", `Nobody called "${given}" on the staff list.`);
}

export const personName = (p) => p.name || p.email;

/** What an event still needs, in words: ["1 Event lead", "Trailer driver"]. */
export function openSpots(ev) {
  const out = ev.roles
    .filter((r) => r.needed > r.confirmed)
    .map((r) => `${r.needed - r.confirmed} ${roleLabel(r.role)}`);
  if (ev.trailerOpen) out.push("Trailer driver");
  return out;
}

export const eventName = (ev) => [ev.title, ev.venue].filter(Boolean).join(" @ ");
