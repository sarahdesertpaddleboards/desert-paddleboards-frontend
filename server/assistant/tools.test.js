import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOOLS, runTool } from "./server.js";
import { testDb } from "./testing/d1.js";

const at = (days, time = "17:30") => `${new Date(Date.now() + days * 86_400_000 - 7 * 3_600_000).toISOString().slice(0, 10)}T${time}:00-07:00`;
let db;
let env;
let emails;
let files;
let commits;

beforeEach(() => {
  db = testDb();
  emails = [];
  env = { STAFF_DB: db, RESEND_API_KEY: "test", GITHUB_CONTENT_TOKEN: "test", CONTENT_BRANCH: "main" };
  db.raw.exec(`
    INSERT INTO staff (id, email, name, role, status, skills, payout_method, payout_handle, phone) VALUES
      ('stf_admin','owner@example.com','Sarah Test','admin','active',NULL,NULL,NULL,NULL),
      ('stf_maya','maya@example.com','Maya Lopez','staff','active','lead,general,trailer','venmo','@maya-secret','(602) 555-0141'),
      ('stf_jordan','jordan@example.com','Jordan Reyes','staff','active','artist,general','zelle','j-secret',NULL),
      ('stf_jo2','jo2@example.com','Jordan Smith','staff','active','general',NULL,NULL,NULL),
      ('stf_gone','gone@example.com','Gary Gone','staff','inactive',NULL,NULL,NULL,NULL);
    INSERT INTO events (id, title, venue, start_at, end_at, staff_needed, trailer_needed) VALUES
      ('evt_aaaaaaaaaaaaaaaaaaaaaaaa','Floating Soundbath','Revel','${at(5)}','${at(5, "18:30")}',2,1),
      ('evt_bbbbbbbbbbbbbbbbbbbbbbbb','Pool Yoga','Solaya','${at(6)}',NULL,1,0),
      ('evt_cccccccccccccccccccccccc','Private Float','Canopy','${at(8)}',NULL,1,0),
      ('evt_dddddddddddddddddddddddd','Past Float','Revel','${at(-9)}',NULL,1,0),
      ('evt_eeeeeeeeeeeeeeeeeeeeeeee','Clashing Float','Canopy','${at(5, "18:00")}',NULL,1,0);
    INSERT INTO event_roles (event_id, role, needed) VALUES
      ('evt_aaaaaaaaaaaaaaaaaaaaaaaa','lead',1),('evt_aaaaaaaaaaaaaaaaaaaaaaaa','artist',1),
      ('evt_bbbbbbbbbbbbbbbbbbbbbbbb','teacher',1),('evt_cccccccccccccccccccccccc','general',1),
      ('evt_dddddddddddddddddddddddd','lead',1),('evt_eeeeeeeeeeeeeeeeeeeeeeee','lead',1);
    INSERT INTO applications (id, event_id, staff_id, status, role, pay_cents, confirmed_at) VALUES
      ('app1','evt_aaaaaaaaaaaaaaaaaaaaaaaa','stf_maya','applied','general',NULL,NULL),
      ('app2','evt_bbbbbbbbbbbbbbbbbbbbbbbb','stf_jordan','applied','general',NULL,NULL),
      ('app3','evt_cccccccccccccccccccccccc','stf_jordan','confirmed','general',5000,'2026-01-01'),
      ('app4','evt_cccccccccccccccccccccccc','stf_maya','applied','general',NULL,NULL),
      ('app5','evt_dddddddddddddddddddddddd','stf_maya','confirmed','lead',8000,'2026-01-01');`);
  files = {
    "src/data/city-classes.json": { cityClasses: [{ id: "sedona-soundbath", slug: "floating-sound-bath-sedona", title: "Sedona Floating Sound Bath", venue: "Sedona Pool", city: "Sedona", bookingUrl: "https://city.test", note: "Café by the pool", sessions: [{ date: at(20).slice(0, 10), time: "19:30" }] }, { id: "santa", slug: "santa", title: "Santa Paddle", city: "Tempe", venue: "Lake", fareharborItemId: 1, sessions: [] }] },
    "src/data/shop.json": { products: [{ slug: "tote", name: "Beach Tote", kind: "physical", priceUsd: 20, blurb: "A tote", image: "/t.jpg", paymentLink: "https://buy.stripe.com/x" }] },
    "src/data/videos.json": { videos: [{ id: "MdXnzx40Kss", title: "Fox 10" }] },
  };
  commits = [];
  vi.stubGlobal("fetch", async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : (input.url ?? input));
    if (url.hostname === "api.resend.com") {
      emails.push(JSON.parse(init.body));
      return Response.json({ id: "em" });
    }
    if (url.hostname === "api.github.com") {
      const path = url.pathname.split("/contents/")[1];
      if (path && init.method === "PUT") {
        const b = JSON.parse(init.body);
        if (b.sha !== `sha${commits.length}`) return Response.json({}, { status: 409 });
        commits.unshift({ sha: `c${commits.length + 1}000000`, path, before: files[path], commit: { message: b.message, committer: { date: new Date().toISOString() } }, parents: [{ sha: `before${commits.length + 1}` }], branch: b.branch });
        files[path] = JSON.parse(Buffer.from(b.content, "base64").toString("utf8"));
        return Response.json({ commit: { sha: commits[0].sha } });
      }
      if (path) {
        const ref = url.searchParams.get("ref");
        const data = ref.startsWith("before") ? commits[commits.length - Number(ref.slice(6))].before : files[path];
        return Response.json({ sha: `sha${commits.length}`, content: Buffer.from(JSON.stringify(data)).toString("base64") });
      }
      return Response.json(commits.filter((c) => c.path === url.searchParams.get("path")).slice(0, 1));
    }
    if (url.pathname === "/experiences/upcoming") return Response.json({ sessions: [] });
    throw new Error(`Unexpected request to ${url}`);
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

async function use(name, args = {}, staffId = "stf_admin") {
  const def = TOOLS.find((d) => d.name === name);
  const parsed = def.input.strict().parse(args);
  const staff = db.raw.prepare("SELECT * FROM staff WHERE id = ?").get(staffId);
  const before = db.queries;
  const res = await runTool(def, { env, db, origin: "https://site.test", staff, clientName: "Claude", waitUntil() {} }, parsed);
  const text = res.content[0].text;
  return { error: res.isError ? text : null, queries: db.queries - before, text, ...(res.isError ? {} : JSON.parse(text)) };
}
/** Preview, then say yes. */
async function approve(name, args) {
  const p = await use(name, args);
  expect(p.needs_yes, p.text).toBe(true);
  return use(name, { ...args, approval_code: p.approval_code });
}
const status = (id) => db.raw.prepare("SELECT status, role, pay_cents, trailer, paid_at FROM applications WHERE id = ?").get(id);
const confirmMaya = { people: [{ event_id: "evt_aaaaaa", person: "Maya", role: "lead", pay: 80, trailer: true }] };

describe("briefing", () => {
  it("answers: where are we, what's missing, who needs deciding on", async () => {
    const b = await use("briefing");
    expect(b.totals).toEqual({ events: 4, fully_staffed: 1, still_short_of_people: 3, people_waiting_for_an_answer: 2 });
    expect(b.needs_your_decision.map((x) => x.event)).toEqual(["Floating Soundbath @ Revel"]);
    expect(b.needs_your_decision[0]).toMatchObject({ still_needs: ["1 Event lead", "1 Artist", "Trailer driver"], waiting: [{ person: "Maya Lopez", can_do: ["lead", "general", "trailer"] }] });
    // Jordan put their name down as event staff, but the yoga event only needs a teacher.
    expect(b.short_and_nobody_suitable_waiting.map((x) => x.event)).toContain("Pool Yoga @ Solaya");
    expect(b.full_but_people_still_waiting[0]).toMatchObject({ event: "Private Float @ Canopy", waiting: ["Maya Lopez"] });
    expect(b.staff_pay_owed).toBe("$80 to 1 people");
    expect(b.calendar_problem).toBeTruthy();
    expect(b.queries).toBeLessThan(25);
  });
  it("says what's new since last time, per person", async () => {
    await use("briefing");
    db.raw.exec("UPDATE staff_settings SET value = '2026-01-01T00:00:00Z' WHERE key LIKE 'assistant_briefing%'");
    const b = await use("briefing");
    expect(b.whats_new.new_signups.some((x) => x.startsWith("Maya Lopez: Floating Soundbath @ Revel"))).toBe(true);
  });
  it("never includes payout details or contact details", async () => {
    for (const [n, a] of [["briefing", {}], ["get_event", { event_id: "evt_aaaaaa" }], ["pay_summary", { paid_details: true }], ["list_staff", {}]]) {
      const { text } = await use(n, a);
      expect(text, n).not.toMatch(/secret|555-0141|@example\.com/);
    }
    expect((await use("list_staff", { contact_details: true, search: "maya" })).staff[0].phone).toBe("(602) 555-0141");
  });
});

describe("confirming", () => {
  it("previews first and sends nothing until the yes", async () => {
    const p = await use("confirm_staff", confirmMaya);
    expect(p.preview.will_confirm_and_message[0]).toMatchObject({ person: "Maya Lopez", role: "Event lead + trailer driver", pay: "$80" });
    expect(emails).toHaveLength(0);
    expect(status("app1").status).toBe("applied");
    const r = await use("confirm_staff", { ...confirmMaya, approval_code: p.approval_code });
    expect(r.results[0]).toMatchObject({ confirmed: true, emailed: true });
    expect(status("app1")).toMatchObject({ status: "confirmed", role: "lead", pay_cents: 8000, trailer: 1 });
    expect(emails).toHaveLength(1);
    expect(db.raw.prepare("SELECT summary FROM assistant_log").get().summary).toContain("Confirmed Maya Lopez");
  });
  it("a code works once, only for the same details, person and tool, and expires", async () => {
    const p = await use("confirm_staff", confirmMaya);
    const code = { approval_code: p.approval_code };
    const pricier = { people: [{ ...confirmMaya.people[0], pay: 800 }] };
    expect((await use("confirm_staff", { ...pricier, ...code })).error).toMatch(/different/);
    expect((await use("confirm_staff", { ...confirmMaya, ...code }, "stf_maya")).error).toMatch(/isn't valid/);
    expect((await use("cancel_event", { event_id: "evt_aaaaaa", ...code })).error).toMatch(/isn't valid/);
    expect((await use("confirm_staff", { ...confirmMaya, approval_code: "made-up" })).error).toMatch(/isn't valid/);
    db.raw.exec("UPDATE assistant_approvals SET expires_at = '2020-01-01'");
    expect((await use("confirm_staff", { ...confirmMaya, ...code })).error).toMatch(/expired/);
    expect(emails).toHaveLength(0);
    await approve("confirm_staff", confirmMaya);
    expect(emails).toHaveLength(1);
  });
  it("pay is required, never assumed", async () => {
    const { pay, ...noPay } = confirmMaya.people[0];
    await expect(use("confirm_staff", { people: [noPay] })).rejects.toThrow(/pay/);
  });
  it("won't guess between two people, and refuses impossible requests", async () => {
    const one = (o) => use("confirm_staff", { people: [{ ...confirmMaya.people[0], trailer: false, ...o }] });
    expect((await one({ person: "Jordan" })).error).toMatch(/More than one/);
    expect((await one({ person: "Nobody" })).error).toMatch(/Nobody called/);
    expect((await one({ person: "Gary Gone" })).error).toMatch(/deactivated/);
    expect((await one({ role: "teacher" })).error).toMatch(/no Teacher spot/);
    expect((await one({ event_id: "evt_cccccc", role: "general" })).error).toMatch(/filled/);
    const both = await use("confirm_staff", { people: [{ ...confirmMaya.people[0], trailer: false }, { ...confirmMaya.people[0], trailer: false, person: "Jordan Reyes" }] });
    expect(both.error).toMatch(/filled/);
  });
  it("warns about clashes, missing skills and people who didn't apply", async () => {
    await approve("confirm_staff", confirmMaya);
    const p = await use("confirm_staff", { people: [{ event_id: "evt_eeeeee", person: "Maya", role: "lead", pay: 50 }] });
    const w = p.preview.will_confirm_and_message[0].warnings.join(" ");
    expect(w).toMatch(/Also confirmed for Floating Soundbath/);
    expect(w).toMatch(/didn't put their name down/);
    const j = await use("confirm_staff", { people: [{ event_id: "evt_eeeeee", person: "Jordan Reyes", role: "lead", pay: 50 }] });
    expect(j.preview.will_confirm_and_message[0].warnings.join(" ")).toMatch(/skills list: Event lead/);
  });
  it("changes pay for someone already confirmed, with one fresh email", async () => {
    const r = await approve("confirm_staff", { people: [{ event_id: "evt_cccccc", person: "Jordan Reyes", role: "general", pay: 65 }] });
    expect(r.results[0].confirmed).toBe(true);
    expect(status("app3")).toMatchObject({ status: "confirmed", pay_cents: 6500 });
    expect(emails).toHaveLength(1);
  });
  it("adds someone new by email", async () => {
    const r = await approve("confirm_staff", { people: [{ event_id: "evt_eeeeee", person: "new@example.com", name: "Nia New", role: "lead", pay: 50 }] });
    expect(r.results[0]).toMatchObject({ person: "Nia New", confirmed: true });
    expect(db.raw.prepare("SELECT status FROM staff WHERE email = 'new@example.com'").get().status).toBe("invited");
  });
  it("three at once stays inside the free plan's 50 queries", async () => {
    const r = await approve("confirm_staff", { people: [confirmMaya.people[0], { event_id: "evt_aaaaaa", person: "Jordan Reyes", role: "artist", pay: 90 }, { event_id: "evt_eeeeee", person: "Jordan Smith", role: "lead", pay: 50 }] });
    expect(r.results.filter((x) => x.confirmed)).toHaveLength(3);
    expect(r.queries).toBeLessThan(47);
  });
});

describe("removing, cancelling, changing", () => {
  it("turning someone down is quiet; taking a confirmed person off asks and tells them", async () => {
    const down = await use("remove_staff", { people: [{ event_id: "evt_cccccc", person: "Maya" }] });
    expect(down.results[0].done).toBe("turned down");
    expect(emails).toHaveLength(0);
    const off = await approve("remove_staff", { people: [{ event_id: "evt_cccccc", person: "Jordan Reyes" }] });
    expect(off.results[0]).toMatchObject({ done: "taken off", told: true });
    expect(emails).toHaveLength(1);
  });
  it("cancelling lists who will be told", async () => {
    const p = await use("cancel_event", { event_id: "evt_cccccc" });
    expect(p.preview.will_be_told).toEqual(["Jordan Reyes"]);
    expect((await use("cancel_event", { event_id: "evt_cccccc", approval_code: p.approval_code })).told).toEqual(["Jordan Reyes"]);
    expect((await use("cancel_event", { event_id: "evt_cccccc", delete: true })).error).toMatch(/can't be deleted/);
  });
  it("an approval stops counting if someone else was confirmed meanwhile", async () => {
    const p = await use("cancel_event", { event_id: "evt_eeeeee" });
    await approve("confirm_staff", { people: [{ event_id: "evt_eeeeee", person: "Maya", role: "lead", pay: 50 }] });
    expect((await use("cancel_event", { event_id: "evt_eeeeee", approval_code: p.approval_code })).error).toMatch(/different/);
  });
  it("moving an event with confirmed people asks, keeps its length, and says nobody was told", async () => {
    const free = await use("update_event", { event_id: "evt_aaaaaa", start: at(5, "18:00").slice(0, 16) });
    expect(free.updated.when).toMatch(/6:00 PM-7:00 PM/);
    const moved = await approve("update_event", { event_id: "evt_cccccc", start: at(9, "10:00").slice(0, 16) });
    expect(moved.tell_them).toEqual(["Jordan Reyes"]);
    expect(emails).toHaveLength(0);
  });
  it("changes only the roles mentioned", async () => {
    await use("update_event", { event_id: "evt_aaaaaa", roles: { general: 2 } });
    expect((await use("get_event", { event_id: "evt_aaaaaa" })).needed).toEqual(["1 Event lead", "1 Artist", "2 Event staff", "Trailer driver"]);
  });
  it("creates an event with the usual roles, and not in the past", async () => {
    const r = await use("create_event", { title: "Private Sound Bath", start: at(12, "10:00").slice(0, 16), venue: "Lake" });
    expect(r.created.still_needs).toEqual(["1 Event lead", "1 Artist", "Trailer driver"]);
    expect((await use("create_event", { title: "Old", start: "2020-01-01T10:00" })).error).toMatch(/past/);
  });
  it("finds events by person, and rejects ids that don't exist", async () => {
    expect((await use("list_events", { search: "jordan r" })).total).toBe(2);
    expect((await use("list_events", { only: "fully_staffed" })).events.map((e) => e.event)).toEqual(["Private Float @ Canopy"]);
    expect((await use("get_event", { event_id: "evt_zzzzzz" })).error).toMatch(/No event/);
    expect((await use("get_event", { event_id: "evt" })).error).toMatch(/No event/);
  });
});

describe("pay", () => {
  it("marks paid after a yes, then can take it back", async () => {
    expect((await use("pay_summary")).owed[0]).toMatchObject({ person: "Maya Lopez", total: "$80", pays_by: "venmo" });
    const r = await approve("mark_paid", { person: "Maya", note: "Venmo Jan 2" });
    expect(r).toMatchObject({ marked_paid: "Maya Lopez", total: "$80", emailed: true });
    expect(status("app5").paid_at).toBeTruthy();
    expect((await use("mark_paid", { person: "Maya" })).error).toMatch(/isn't owed/);
    expect((await approve("mark_paid", { person: "Maya", event_ids: ["evt_dddddd"], undo: true })).undone).toBe(1);
    expect(status("app5").paid_at).toBe(null);
  });
});

describe("staff", () => {
  it("inviting asks first; admins can't be deactivated here", async () => {
    const r = await approve("save_staff", { email: "zoe@example.com", name: "Zoe", skills: ["artist"] });
    expect(r).toMatchObject({ invited: "Zoe", emailed: true });
    expect(db.raw.prepare("SELECT skills, role FROM staff WHERE email = 'zoe@example.com'").get()).toEqual({ skills: "artist", role: "staff" });
    db.raw.exec("UPDATE staff SET role = 'admin' WHERE id = 'stf_jo2'");
    expect((await use("save_staff", { person: "Jordan Smith", active: false })).error).toMatch(/website/);
  });
});

describe("test site", () => {
  it("holds every message but behaves normally", async () => {
    env.STAFF_HOLD_MESSAGES = "1";
    expect((await approve("confirm_staff", confirmMaya)).results[0].confirmed).toBe(true);
    expect(emails).toHaveLength(0);
    expect(db.raw.prepare("SELECT error FROM email_log").get().error).toBe("held_test_site");
    expect((await use("briefing")).test_site).toMatch(/held back/);
  });
  it("never claims a held message was sent", async () => {
    env.STAFF_HOLD_MESSAGES = "1";
    const answers = [
      (await approve("confirm_staff", confirmMaya)).results[0],
      (await approve("remove_staff", { people: [{ event_id: "evt_aaaaaa", person: "Maya" }] })).results[0],
      await approve("cancel_event", { event_id: "evt_cccccc" }),
      await approve("mark_paid", { person: "Maya" }),
      await approve("save_staff", { email: "zoe@example.com", name: "Zoe" }),
    ];
    for (const a of answers) {
      expect(a.messages, JSON.stringify(a)).toMatch(/^NOT sent/);
      for (const k of ["emailed", "texted", "told"]) expect(a).not.toHaveProperty(k);
    }
    expect(answers[2].would_have_told).toEqual(["Jordan Reyes"]);
    expect(emails).toHaveLength(0);
  });
});

describe("website", () => {
  const day = (n) => at(n).slice(0, 10);
  it("adds a date straight away, on the right branch, keeping everything else", async () => {
    const r = await use("change_class_dates", { class: "sedona", add: [{ date: day(27), time: "19:30" }] });
    expect(r.added).toHaveLength(1);
    expect(commits[0].branch).toBe("main");
    expect(commits[0].commit.message).toMatch(/^Website: Sedona .*\(Sarah, via assistant\) \[assistant\]$/);
    expect(files["src/data/city-classes.json"].cityClasses[0]).toMatchObject({ note: "Café by the pool", sessions: [{ time: "19:30" }, { time: "19:30" }] });
  });
  it("stops dates that make no sense and points out odd ones", async () => {
    const add = (o) => use("change_class_dates", { class: "sedona", add: [{ date: day(27), time: "19:30", ...o }] });
    expect((await add({ date: "2020-01-01" })).error).toMatch(/past/);
    expect((await add({ date: "2027-02-30" })).error).toMatch(/real date/);
    expect((await add({ time: "7:30pm" })).error).toMatch(/24-hour/);
    expect((await add({ time: "02:00" })).error).toMatch(/AM or PM/);
    expect((await add({ date: day(20) })).error).toMatch(/already/);
    expect((await add({ booking_url: "javascript:alert(1)" })).error).toMatch(/https/);
    expect(commits).toHaveLength(0);
    expect((await add({ date: day(28) })).please_check.join()).toMatch(/has not been on a/);
  });
  it("asks before removing an upcoming date, and can put it back", async () => {
    await approve("change_class_dates", { class: "sedona", remove: [{ date: day(20) }] });
    expect(files["src/data/city-classes.json"].cityClasses[0].sessions).toHaveLength(0);
    expect((await use("briefing")).website_classes_with_no_upcoming_dates).toEqual(["Sedona Floating Sound Bath"]);
    await approve("undo_website_change", { section: "city_classes" });
    expect(files["src/data/city-classes.json"].cityClasses[0].sessions).toHaveLength(1);
  });
  it("won't undo a change someone else made", async () => {
    await use("save_class", { class: "sedona", note: "New words" });
    commits[0].commit.message = "Update from Pages CMS";
    expect((await use("undo_website_change", { section: "city_classes" })).error).toMatch(/wasn't made by the assistant/);
  });
  it("wording goes live; prices, new pages and new products ask first", async () => {
    expect((await use("save_class", { class: "sedona", note: "Nice" })).saved).toBeTruthy();
    expect((await use("save_class", { class: "sedona", price: 45 })).needs_yes).toBe(true);
    expect((await use("save_class", { title: "Mesa Float", venue: "Mesa Pool", city: "Mesa", address: "1 Main St", booking_url: "https://mesa.test/x" })).needs_yes).toBe(true);
    expect((await use("save_shop_product", { product: "tote", description: "Roomy" })).saved).toBe("Beach Tote");
    const price = await use("save_shop_product", { product: "tote", price: 25 });
    expect(price.preview.warning).toMatch(/still charges the old price/);
    expect((await use("save_shop_product", { product: "tote", payment_link: "https://evil.test/pay" })).error).toMatch(/Stripe/);
    expect(commits).toHaveLength(2);
  });
  it("an approved price can't land on top of someone else's edit", async () => {
    const p = await use("save_shop_product", { product: "tote", price: 25 });
    await use("save_shop_product", { product: "tote", description: "Changed meanwhile" });
    expect((await use("save_shop_product", { product: "tote", price: 25, approval_code: p.approval_code })).error).toMatch(/different/);
  });
  it("swaps videos from any YouTube link", async () => {
    await use("change_videos", { add: { youtube: "https://youtu.be/2IHU5USFdr0?t=3", title: "News" }, remove: "Fox" });
    expect(files["src/data/videos.json"].videos).toEqual([{ id: "2IHU5USFdr0", title: "News" }]);
    expect((await use("change_videos", { add: { youtube: "https://evil.test/watch?v=2IHU5USFdr1", title: "x" } })).error).toMatch(/isn't a YouTube/);
  });
  it("says plainly when the key isn't set up", async () => {
    env.GITHUB_CONTENT_TOKEN = "";
    expect((await use("website_content", { section: "shop" })).error).toMatch(/isn't switched on/);
    expect((await use("briefing")).totals.events).toBe(4);
  });
});

describe("bookings", () => {
  it("before the switch: says so", async () => {
    expect((await use("bookings_overview")).our_checkout).toMatch(/Not switched on/);
    expect((await use("guest_list", { event_id: "evt_aaaaaa" })).error).toMatch(/still in FareHarbor/);
  });
  it("after the switch: counts, money and guest list", async () => {
    // The columns these tools read, as in the booking-engine branch's migrations.
    db.raw.exec(`
      CREATE TABLE products (id TEXT, title TEXT, venue_key TEXT);
      CREATE TABLE booking_sessions (id TEXT, product_id TEXT, org_id TEXT, start_at TEXT, end_at TEXT, capacity INTEGER, staff_event_id TEXT, status TEXT);
      CREATE TABLE orders (id TEXT, session_id TEXT, customer_name TEXT, customer_email TEXT, customer_phone TEXT, qty INTEGER, refunded_qty INTEGER DEFAULT 0, total_cents INTEGER, status TEXT, waiver_signed_at TEXT, created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
      CREATE TABLE payments (id TEXT, order_id TEXT, kind TEXT, amount_cents INTEGER, status TEXT);
      INSERT INTO products VALUES ('p1','Mountain Bridge Float','mountain bridge');
      INSERT INTO booking_sessions VALUES ('ses_aaaaaaaaaaaaaaaaaaaaaaaa','p1','dpb','${at(5)}',NULL,20,'evt_aaaaaaaaaaaaaaaaaaaaaaaa','open');
      INSERT INTO orders (id, session_id, customer_name, customer_email, qty, refunded_qty, total_cents, status) VALUES
        ('o1','ses_aaaaaaaaaaaaaaaaaaaaaaaa','Gina Guest','gina@example.com',3,1,12000,'partially_refunded'),
        ('o2','ses_aaaaaaaaaaaaaaaaaaaaaaaa','Walt Waiting','w@example.com',2,0,8000,'pending'),
        ('o3','ses_aaaaaaaaaaaaaaaaaaaaaaaa','Rae Refunded','r@example.com',1,1,4000,'refunded');
      INSERT INTO payments VALUES ('x1','o1','charge',12000,'completed'),('x2','o1','refund',4000,'completed'),('x3','o3','charge',4000,'completed'),('x4','o3','refund',4000,'pending');`);
    const o = await use("bookings_overview");
    expect(o.our_checkout[0]).toMatchObject({ booked: "2/20", taken: "$80", quiet_and_soon: true });
    expect((await use("briefing")).bookings).toMatchObject({ booked: 2, places: 20 });
    const g = await use("guest_list", { event_id: "evt_aaaaaa" });
    expect(g).toMatchObject({ guests: "2/20", list: [{ name: "Gina Guest", tickets: 2 }], fully_refunded_orders: 1 });
    expect(g.text).not.toContain("@example.com");
  });
});
