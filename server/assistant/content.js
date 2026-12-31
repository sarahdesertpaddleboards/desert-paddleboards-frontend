/**
 * Changes to the website's content files, as pure functions with the sense
 * checks Sarah asked for ("something must check first that a change makes
 * sense", 26 Dec 2026). Each returns the new data plus anything worth a second look.
 */
import { HttpError, cleanText } from "../staff/http.js";
import { phoenixToday } from "../../src/lib/phoenix-date.ts";
import { when } from "./shared.js";

const bad = (msg) => new HttpError(400, "check_failed", msg);
const iso = (s) => `${s.date}T${s.time}:00-07:00`;
export const addDays = (key, n) => new Date(Date.parse(`${key}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekday = (s) => when(iso(s)).slice(0, 3);
export const sessionText = (s) => when(iso(s), s.endTime ? `${s.date}T${s.endTime}:00-07:00` : null);

export const isUpcomingSession = (s, today = phoenixToday()) => s.date >= today;

/** City-run classes with nothing coming up. One-off events that book through FareHarbor don't count. */
export function classesWithoutDates(data, today = phoenixToday()) {
  return data.cityClasses.filter((c) => !c.fareharborItemId && !c.sessions.some((s) => isUpcomingSession(s, today))).map((c) => c.title);
}

function httpsUrl(raw, what) {
  let u;
  try {
    u = new URL(String(raw).trim());
  } catch {
    throw bad(`${what} needs to be a full web address starting with https://.`);
  }
  if (u.protocol !== "https:" || u.username || u.password) throw bad(`${what} needs to start with https://.`);
  return u.toString();
}

function checkDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(`${date}T12:00:00Z`).toString() === "Invalid Date" || addDays(date, 0) !== date) {
    throw bad(`"${date}" isn't a real date. Use YYYY-MM-DD.`);
  }
  return date;
}

function checkTime(time, what) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw bad(`"${time}" isn't a valid ${what}. Use 24-hour HH:MM, e.g. 19:30.`);
  return time;
}

export function findClass(data, given) {
  const q = String(given).trim().toLowerCase();
  const exact = data.cityClasses.filter((c) => [c.id, c.slug, c.title.toLowerCase()].includes(q));
  const hits = exact.length ? exact : data.cityClasses.filter((c) => `${c.title} ${c.city} ${c.venue}`.toLowerCase().includes(q));
  if (hits.length === 1) return hits[0];
  if (!hits.length) throw new HttpError(404, "not_found", `No class or event matches "${given}". There are: ${data.cityClasses.map((c) => c.id).join(", ")}.`);
  throw new HttpError(409, "ambiguous", `"${given}" matches ${hits.map((c) => c.id).join(", ")}. Ask which one.`);
}

/** Add and remove dates on one class. Returns { data, cls, added, removed, removedUpcoming, check }. */
export function changeDates(original, { cls: given, add = [], remove = [] }, today = phoenixToday()) {
  const data = structuredClone(original);
  const cls = findClass(data, given);
  const check = [];
  const removed = remove.map((r) => {
    const hits = cls.sessions.filter((s) => s.date === r.date && (!r.time || s.time === r.time));
    if (!hits.length) throw new HttpError(404, "not_found", `${cls.title} has no date on ${r.date}${r.time ? ` at ${r.time}` : ""}.`);
    if (hits.length > 1) throw bad(`${cls.title} has more than one session on ${r.date}. Give the time too.`);
    cls.sessions.splice(cls.sessions.indexOf(hits[0]), 1);
    return hits[0];
  });
  const usual = [...cls.sessions, ...removed];
  const added = add.map((s) => {
    const next = { date: checkDate(s.date), time: checkTime(s.time, "start time") };
    if (s.end_time) {
      next.endTime = checkTime(s.end_time, "end time");
      if (next.endTime <= next.time) throw bad(`The end time (${next.endTime}) is before the start (${next.time}).`);
    }
    if (s.booking_url) next.bookingUrl = httpsUrl(s.booking_url, "The registration link");
    if (next.date < today) throw bad(`${sessionText(next)} is in the past. Check the year.`);
    if (next.date > addDays(today, 548)) throw bad(`${sessionText(next)} is more than 18 months away. Check the year.`);
    if (next.time < "05:00" || next.time > "22:00") throw bad(`${sessionText(next)} is an odd time for a class. Check AM or PM.`);
    if (cls.sessions.some((x) => x.date === next.date && x.time === next.time)) throw bad(`${sessionText(next)} is already on the website.`);
    if (usual.length && !usual.some((x) => weekday(x) === weekday(next))) check.push(`${sessionText(next)}: this class has not been on a ${weekday(next)} before.`);
    if (usual.length && !usual.some((x) => Math.abs(Number(x.time.slice(0, 2)) - Number(next.time.slice(0, 2))) <= 2)) check.push(`${sessionText(next)}: a different time of day from usual.`);
    if (cls.sessions.some((x) => x.date === next.date)) check.push(`${sessionText(next)}: there is already another session that day.`);
    cls.sessions.push(next);
    return next;
  });
  cls.sessions.sort((a, b) => iso(a).localeCompare(iso(b)));
  if (cls.fareharborItemId && (added.length || removed.length)) check.push("This one books through FareHarbor: the date has to match there too, and only a person can change FareHarbor.");
  return { data, cls, added, removed, removedUpcoming: removed.filter((s) => isUpcomingSession(s, today)), check };
}

const slugify = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);

/** Create or edit a class's details. Returns { data, cls, isNew, changed, askFirst }. */
export function saveClass(original, given, fields) {
  const data = structuredClone(original);
  const isNew = !given;
  let cls;
  if (isNew) {
    for (const k of ["title", "venue", "city", "address", "booking_url"]) if (!cleanText(fields[k], 200)) throw bad(`A new class needs: title, venue, city, address and booking_url. Missing: ${k}.`);
    const slug = slugify(`${fields.title} ${fields.city}`);
    if (data.cityClasses.some((c) => c.slug === slug || c.id === slug)) throw bad("A class with that name in that city already exists. Edit it instead.");
    cls = { title: "", slug, venue: "", city: "", state: "AZ", address: "", bookingUrl: "", bookingLabel: `Register with ${cleanText(fields.city, 60)}`, sessions: [], id: slug };
    data.cityClasses.push(cls);
  } else {
    cls = findClass(data, given);
  }
  const text = { title: 100, venue: 100, city: 60, address: 200, booking_label: 60, note: 1200 };
  const keys = { booking_label: "bookingLabel", booking_url: "bookingUrl", is_free: "isFree" };
  const changed = {};
  const set = (field, value) => {
    const key = keys[field] ?? field;
    if (cls[key] === value) return;
    changed[field] = { from: cls[key] ?? null, to: value };
    cls[key] = value;
  };
  for (const [field, max] of Object.entries(text)) {
    if (fields[field] === undefined) continue;
    if (String(fields[field]).length > max) throw bad(`${field} is too long (up to ${max} characters).`);
    const value = cleanText(fields[field], max);
    if (!value) throw bad(`${field} can't be empty.`);
    set(field, value);
  }
  if (fields.booking_url !== undefined) set("booking_url", httpsUrl(fields.booking_url, "The registration link"));
  if (fields.price !== undefined) {
    if (!(fields.price >= 0 && fields.price <= 1000)) throw bad("Price should be between $0 and $1,000.");
    set("price", fields.price);
  }
  if (fields.is_free !== undefined) set("is_free", fields.is_free);
  if (cls.isFree && cls.price) throw bad("It can't be free and have a price. Say which.");
  if (!Object.keys(changed).length) throw bad("Nothing would change.");
  // A new page or a price needs a yes first; wording doesn't (agreed list, 26 Dec 2026).
  return { data, cls, isNew, changed, askFirst: isNew || "price" in changed || "is_free" in changed };
}

function stripeLink(raw) {
  if (raw === "") return "";
  const url = httpsUrl(raw, "The payment link");
  if (new URL(url).hostname !== "buy.stripe.com") throw bad("Payment links must be Stripe links (https://buy.stripe.com/...).");
  return url;
}

/** Create, edit or remove a shop product. */
export function saveProduct(original, given, fields) {
  const data = structuredClone(original);
  const q = given?.trim().toLowerCase();
  const hits = q ? data.products.filter((p) => p.slug === q || p.name.toLowerCase().includes(q)) : [];
  const exact = hits.find((p) => p.slug === q || p.name.toLowerCase() === q);
  const isNew = !q;
  if (!isNew && !exact && hits.length !== 1) {
    throw new HttpError(hits.length ? 409 : 404, "which_product", `${hits.length ? "More than one" : "No"} product matches "${given}". There are: ${data.products.map((p) => p.slug).join(", ")}.`);
  }
  let p = exact ?? hits[0];
  if (fields.remove) {
    if (isNew) throw bad("Say which product to remove.");
    data.products.splice(data.products.indexOf(p), 1);
    return { data, product: p, changed: { remove: true }, askFirst: true };
  }
  if (isNew) {
    if (!cleanText(fields.name, 100) || fields.price === undefined || !cleanText(fields.description, 1200)) throw bad("A new product needs a name, price and description.");
    const slug = slugify(fields.name);
    if (data.products.some((x) => x.slug === slug)) throw bad("A product with that name already exists.");
    p = { slug, name: "", kind: fields.kind ?? "physical", priceUsd: 0, blurb: "", image: "", paymentLink: "" };
    data.products.push(p);
  }
  const changed = {};
  const set = (obj, key, value, label) => {
    if (obj[key] === value) return;
    changed[label] = { from: obj[key] ?? null, to: value };
    obj[key] = value;
  };
  const price = (n) => {
    if (!Number.isInteger(n) || n < 1 || n > 5000) throw bad("Prices are whole dollars between $1 and $5,000.");
    return n;
  };
  if (fields.name !== undefined) set(p, "name", cleanText(fields.name, 100) || p.name, "name");
  if (fields.description !== undefined) set(p, "blurb", cleanText(fields.description, 1200) || p.blurb, "description");
  if (fields.price_note !== undefined) set(p, "priceNote", cleanText(fields.price_note, 80) ?? "", "price_note");
  if (fields.option) {
    const o = (p.options ?? []).find((x) => x.label.toLowerCase() === fields.option.trim().toLowerCase());
    if (!o) throw bad(`${p.name} has no "${fields.option}" option. It has: ${(p.options ?? []).map((x) => x.label).join(", ") || "none"}.`);
    if (fields.price !== undefined) set(o, "priceUsd", price(fields.price), `${o.label} price`);
    if (fields.payment_link !== undefined) set(o, "paymentLink", stripeLink(fields.payment_link), `${o.label} payment_link`);
    // The headline "from" price follows the cheapest option.
    set(p, "priceUsd", Math.min(...p.options.map((x) => x.priceUsd)), "from_price");
  } else {
    if (p.options?.length && (fields.price !== undefined || fields.payment_link !== undefined)) throw bad(`${p.name} has options (${p.options.map((x) => x.label).join(", ")}). Say which one to change.`);
    if (fields.price !== undefined) set(p, "priceUsd", price(fields.price), "price");
    if (fields.payment_link !== undefined) set(p, "paymentLink", stripeLink(fields.payment_link), "payment_link");
  }
  if (!Object.keys(changed).length) throw bad("Nothing would change.");
  return { data, product: p, isNew, changed, askFirst: isNew || Object.keys(changed).some((k) => /price|payment_link/.test(k)) };
}

/** "https://youtu.be/abc", a watch link or a bare id → the 11-character id. */
export function youtubeId(raw) {
  const s = String(raw).trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^(www|m)\./, "");
    const id = host === "youtu.be" ? u.pathname.slice(1) : host === "youtube.com" ? (u.searchParams.get("v") ?? /^\/(?:shorts|embed|live)\/([\w-]{11})/.exec(u.pathname)?.[1]) : null;
    if (id && /^[\w-]{11}$/.test(id)) return id;
  } catch {
    /* not a link */
  }
  throw bad(`"${raw}" isn't a YouTube link or video ID.`);
}

export function changeVideos(original, { add, remove, first }) {
  const data = structuredClone(original);
  const find = (given) => {
    const q = String(given).trim().toLowerCase();
    const hits = data.videos.filter((v) => v.id.toLowerCase() === q || v.title.toLowerCase().includes(q));
    if (hits.length !== 1) throw new HttpError(404, "which_video", `${hits.length ? "More than one" : "No"} video matches "${given}". There are: ${data.videos.map((v) => v.title).join("; ")}.`);
    return hits[0];
  };
  const done = [];
  if (remove) {
    const v = find(remove);
    if (data.videos.length === 1 && !add) throw bad("That's the only video. Add another before removing it.");
    data.videos.splice(data.videos.indexOf(v), 1);
    done.push(`remove "${v.title}"`);
  }
  if (add) {
    const id = youtubeId(add.youtube);
    const title = cleanText(add.title, 120);
    if (!title) throw bad("Give the video a title.");
    if (data.videos.some((v) => v.id === id)) throw bad("That video is already on the homepage.");
    data.videos.push({ id, title });
    done.push(`add "${title}"`);
  }
  if (first) {
    const v = find(first);
    data.videos.splice(data.videos.indexOf(v), 1);
    data.videos.unshift(v);
    done.push(`put "${v.title}" first`);
  }
  if (!done.length) throw bad("Say what to add, remove or put first.");
  return { data, done, askFirst: Boolean(remove && !add) };
}
