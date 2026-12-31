/** Website content: what Pages CMS edits (class dates, shop, homepage videos), by asking. */
import * as z from "zod/v4";
import { HttpError } from "../../staff/http.js";
import { changeDates, changeVideos, isUpcomingSession, saveClass, saveProduct, sessionText } from "../content.js";
import { SECTIONS, lastChange, readSection, writeSection } from "../github.js";
import { compact, gate, when } from "../shared.js";

const approval = z.string().optional().describe("Only after the person said yes to the preview");
const section = z.enum(Object.keys(SECTIONS));
const LIVE = "On the website in about 3 minutes.";
const changes = (c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v === true ? true : `${v.from ?? "(blank)"} -> ${v.to === "" ? "(blank)" : v.to}`]));

async function save(t, name, file, data, message) {
  const by = `${(t.staff.name || "an admin").split(" ")[0]}, via assistant`;
  const r = await writeSection(t.env, name, { data, sha: file.sha, message, by });
  t.log(`Website: ${message}`);
  return r;
}

/** Confirmed staff on the events behind these class dates, so removing one isn't a surprise. */
async function staffOn(db, cls, sessions) {
  if (!sessions.length) return [];
  const { results } = await db
    .prepare(
      `SELECT e.start_at, COUNT(a.id) AS n FROM events e JOIN applications a ON a.event_id = e.id AND a.status = 'confirmed'
        WHERE e.title = ?1 AND e.status != 'cancelled' AND e.start_at IN (SELECT value FROM json_each(?2)) GROUP BY e.id`,
    )
    .bind(cls.title, JSON.stringify(sessions.map((s) => `${s.date}T${s.time}:00-07:00`)))
    .all();
  return results.map((r) => `${when(r.start_at)}: ${r.n} staff confirmed. Removing the date doesn't cancel them; use cancel_event too.`);
}

export const websiteTools = [
  {
    name: "website_content",
    title: "See website content",
    kind: "read",
    description: "What is on the website now: city class dates and featured events, shop products, or homepage videos.",
    input: z.object({ section }),
    async run(t, a) {
      const { data } = await readSection(t.env, a.section);
      if (a.section === "videos") return data;
      if (a.section === "shop") {
        return compact({ products: data.products.map((p) => ({ product: p.slug, name: p.name, price: p.priceUsd, price_note: p.priceNote, description: p.blurb, options: p.options?.map((o) => `${o.label} $${o.priceUsd}${o.paymentLink ? "" : " (coming soon)"}`), coming_soon: !p.options?.length && !p.paymentLink })) });
      }
      return compact({
        classes: data.cityClasses.map((c) => ({
          class: c.id, title: c.title, venue: c.venue, city: c.city, price: c.isFree ? "free" : c.price,
          books_through: c.fareharborItemId ? "FareHarbor" : c.bookingUrl, note: c.note,
          upcoming: c.sessions.filter((s) => isUpcomingSession(s)).map(sessionText),
          past_dates_still_listed: c.sessions.filter((s) => !isUpcomingSession(s)).length || null,
        })),
      });
    },
  },
  {
    name: "change_class_dates",
    title: "Change class dates",
    kind: "approve",
    description: "Add or remove dates for a city class or featured event on the website calendar. FareHarbor sessions can't be changed here. Adding goes straight live; removing an upcoming date asks first. A matching staff event appears by itself.",
    input: z.object({
      class: z.string().describe("Class id, city or title"),
      add: z.array(z.object({ date: z.string().describe("YYYY-MM-DD"), time: z.string().describe("24-hour HH:MM"), end_time: z.string().optional(), booking_url: z.string().optional().describe("Registration link for this date only") })).max(30).optional(),
      remove: z.array(z.object({ date: z.string(), time: z.string().optional() })).max(30).optional(),
      approval_code: approval,
    }),
    async run(t, a) {
      const file = await readSection(t.env, "city_classes");
      const r = changeDates(file.data, { cls: a.class, add: a.add, remove: a.remove });
      if (!r.added.length && !r.removed.length) throw new HttpError(400, "nothing", "Say which dates to add or remove.");
      if (r.removedUpcoming.length) {
        const ask = await gate(t, "change_class_dates", a, compact({
          class: r.cls.title, will_remove: r.removed.map(sessionText), will_add: r.added.map(sessionText), staff: await staffOn(t.db, r.cls, r.removedUpcoming), check: r.check,
        }), { sha: file.sha });
        if (ask) return ask;
      }
      const words = [r.added.length && `add ${r.added.map((s) => s.date).join(", ")}`, r.removed.length && `remove ${r.removed.map((s) => s.date).join(", ")}`].filter(Boolean).join("; ");
      const c = await save(t, "city_classes", file, r.data, `${r.cls.title}: ${words}`);
      return compact({ saved: r.cls.title, added: r.added.map(sessionText), removed: r.removed.map(sessionText), please_check: r.check, live: LIVE, ...c });
    },
  },
  {
    name: "save_class",
    title: "Add or edit a class page",
    kind: "approve",
    description: "Edit a city class or featured event's wording, address or registration link (goes straight live), or its price, or create a new one (asks first).",
    input: z.object({
      class: z.string().optional().describe("Existing class; leave out for a new one"), title: z.string().optional(), venue: z.string().optional(), city: z.string().optional(),
      address: z.string().optional(), booking_url: z.string().optional(), booking_label: z.string().optional().describe("Button text"), note: z.string().optional().describe("Description on the page"),
      price: z.number().optional(), is_free: z.boolean().optional(), approval_code: approval,
    }),
    async run(t, a) {
      const file = await readSection(t.env, "city_classes");
      const { class: given, approval_code, ...fields } = a;
      const r = saveClass(file.data, given, fields);
      if (r.askFirst) {
        const ask = await gate(t, "save_class", a, { [r.isNew ? "new_page" : "class"]: r.cls.title, changes: changes(r.changed) }, { sha: file.sha });
        if (ask) return ask;
      }
      const c = await save(t, "city_classes", file, r.data, `${r.isNew ? "new class" : "edit"} ${r.cls.title}`);
      return { saved: r.cls.title, changes: changes(r.changed), live: LIVE, next: r.isNew ? "Add its dates with change_class_dates. A photo has to be added by Nick or in Pages CMS." : undefined, ...c };
    },
  },
  {
    name: "save_shop_product",
    title: "Add, edit or remove a shop product",
    kind: "approve",
    description: "Wording goes straight live. Prices, payment links, new products and removals ask first. The Stripe link charges its own price, so a price change needs a new Stripe link too.",
    input: z.object({
      product: z.string().optional().describe("Existing product; leave out for a new one"), name: z.string().optional(), description: z.string().optional(),
      price: z.number().optional().describe("Whole dollars"), price_note: z.string().optional(), option: z.string().optional().describe("Variant the price or link is for, e.g. New"),
      payment_link: z.string().optional().describe("https://buy.stripe.com/...; empty = coming soon"), kind: z.enum(["physical", "digital"]).optional(), remove: z.boolean().optional(), approval_code: approval,
    }),
    async run(t, a) {
      const file = await readSection(t.env, "shop");
      const { product, approval_code, ...fields } = a;
      const r = saveProduct(file.data, product, fields);
      const priceOnly = Object.keys(r.changed).some((k) => / ?price$/.test(k)) && fields.payment_link === undefined && !r.isNew;
      const warning = priceOnly ? "The Stripe payment link still charges the old price. Get a new link from Stripe and add it too." : null;
      if (r.askFirst) {
        const ask = await gate(t, "save_shop_product", a, compact({ product: r.product.name, changes: changes(r.changed), warning }), { sha: file.sha });
        if (ask) return ask;
      }
      const c = await save(t, "shop", file, r.data, `shop: ${fields.remove ? "remove" : r.isNew ? "add" : "edit"} ${r.product.name}`);
      return compact({ saved: r.product.name, changes: changes(r.changed), warning, live: LIVE, ...c });
    },
  },
  {
    name: "change_videos",
    title: "Change homepage videos",
    kind: "approve",
    description: "Add or swap a YouTube video on the homepage, or put one first (straight live). Only removing one asks first.",
    input: z.object({ add: z.object({ youtube: z.string().describe("Link or video id"), title: z.string() }).optional(), remove: z.string().optional().describe("Title or id"), first: z.string().optional().describe("Title or id to show first"), approval_code: approval }),
    async run(t, a) {
      const file = await readSection(t.env, "videos");
      const r = changeVideos(file.data, a);
      if (r.askFirst) {
        const ask = await gate(t, "change_videos", a, { will: r.done }, { sha: file.sha });
        if (ask) return ask;
      }
      const c = await save(t, "videos", file, r.data, `videos: ${r.done.join(", ")}`);
      return { done: r.done, live: LIVE, ...c };
    },
  },
  {
    name: "undo_website_change",
    title: "Put the website back",
    kind: "approve",
    description: "Undo the assistant's latest change to one part of the website. Asks first.",
    input: z.object({ section, approval_code: approval }),
    async run(t, a) {
      const file = await readSection(t.env, a.section);
      const last = await lastChange(t.env, a.section);
      const ask = await gate(t, "undo_website_change", a, { will_undo: last.message, made: when(last.at) }, { change: last.sha });
      if (ask) return ask;
      const before = await last.before();
      const c = await save(t, a.section, file, before.data, `put back: ${last.message.replace(/^Website: /, "").replace(/ \([^()]*via assistant\)$/, "")}`);
      return { undone: last.message, live: LIVE, ...c };
    },
  },
];
