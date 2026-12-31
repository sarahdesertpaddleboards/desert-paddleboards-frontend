import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { phoenixToday } from "../../src/lib/phoenix-date.ts";
import { addDays } from "./content.js";
import { TOOLS, runTool } from "./server.js";
import { testDb } from "./testing/d1.js";

const def = TOOLS.find((d) => d.name === "change_ads");
const inDays = (n) => addDays(phoenixToday(), n);
const end = (n) => `${inDays(n)}T23:59:59-0700`;
let db;
let env;
let meta; // what "Meta" holds
let posts;
let spent;
let refuse;

const set = (id, extra) => ({ id, name: `${id} set`, status: "ACTIVE", daily_budget: "0", lifetime_budget: "0", budget_remaining: "0", start_time: end(-20), ...extra });
const campaign = (id, name, status, sets, extra) => ({ id, name, status, effective_status: status, adsets: { data: sets }, ...extra });

beforeEach(() => {
  db = testDb();
  db.raw.exec("INSERT INTO staff (id, email, name, role, status) VALUES ('stf_admin','owner@example.com','Sarah Test','admin','active')");
  env = { META_ADS_LOGIN: JSON.stringify({ token: "SECRETTOKEN", account_id: "999", limits: { campaign: 10_000, month: 30_000 }, approver: "owner@example.com" }) };
  spent = "50.00";
  posts = [];
  refuse = null;
  meta = [
    campaign("1", "Kiwanis Float", "ACTIVE", [set("11", { lifetime_budget: "7000", budget_remaining: "4000", end_time: end(5) })]),
    campaign("2", "Solaya Float", "PAUSED", [set("21", { lifetime_budget: "6000", budget_remaining: "6000", end_time: end(8) })]),
    campaign("3", "Endless Daily", "PAUSED", [set("31", { daily_budget: "500" })]),
    campaign("4", "Big Shared", "PAUSED", [set("41", { end_time: end(10) })], { lifetime_budget: "20000", budget_remaining: "20000" }),
    campaign("5", "Two Sets", "PAUSED", [set("51", { daily_budget: "500", end_time: end(4) }), set("52", { daily_budget: "500", end_time: end(4) })]),
    campaign("6", "Finished Float", "PAUSED", [set("61", { lifetime_budget: "5000", budget_remaining: "0", end_time: end(-3) })]),
  ];
  vi.stubGlobal("fetch", async (input, init = {}) => {
    const url = new URL(input);
    if (url.origin !== "https://graph.facebook.com") throw new Error(`Unexpected request to ${url}`);
    if (init.method === "POST") {
      if (refuse) return Response.json({ error: refuse }, { status: 400 });
      const id = url.pathname.split("/").pop();
      const body = Object.fromEntries(new URLSearchParams(init.body));
      posts.push({ id, body });
      const target = meta.find((c) => c.id === id) ?? meta.flatMap((c) => c.adsets.data).find((s) => s.id === id);
      if (body.lifetime_budget) target.budget_remaining = String(Number(body.lifetime_budget) - (Number(target.lifetime_budget) - Number(target.budget_remaining)));
      Object.assign(target, body);
      return Response.json({ success: true });
    }
    if (url.pathname.endsWith("/campaigns")) return Response.json({ data: structuredClone(meta) });
    if (url.pathname.endsWith("/insights")) return Response.json({ data: [{ spend: spent }] });
    return Response.json({ currency: "USD", account_status: 1, spend_cap: "0", amount_spent: "0" });
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

const SARAH = { id: "stf_admin", email: "Owner@example.com" };
const use = async (args, staff = SARAH) => {
  const res = await runTool(def, { env, db, origin: "https://site.test", staff, clientName: "Claude", waitUntil() {} }, def.input.strict().parse(args));
  return res.isError ? { error: res.content[0].text } : JSON.parse(res.content[0].text);
};
const approve = async (args) => {
  const p = await use(args);
  expect(p.needs_yes, p.error).toBe(true);
  expect(posts).toHaveLength(0);
  return use({ ...args, approval_code: p.approval_code });
};

describe("change_ads", () => {
  it("shows the money first and does nothing until the yes", async () => {
    const p = await use({ campaign: "Solaya", action: "switch_on" });
    expect(p.preview).toMatchObject({ campaign: "Solaya Float", budget: "$60 in total", could_still_spend: "$60", all_ads: "Up to $150 of the $300 monthly limit" });
    expect(p.preview.action).toMatch(/real money/);
    expect(p.preview.warnings[0]).toMatch(/account spending limit isn't set/);
    expect(posts).toHaveLength(0);
    const r = await use({ campaign: "Solaya", action: "switch_on", approval_code: p.approval_code });
    expect(r).toMatchObject({ done: true, now: { on: "yes", budget: "$60 in total" } });
    expect(posts).toEqual([{ id: "2", body: { status: "ACTIVE" } }]);
    expect(db.raw.prepare("SELECT summary FROM assistant_log").get().summary).toMatch(/Solaya Float \(2\): switch_on/);
  });
  it("lets nobody but the approver change an ad, not even with her code", async () => {
    const args = { campaign: "Kiwanis Float", action: "pause" };
    const { approval_code } = await use(args);
    for (const staff of [{ id: "stf_b", email: "helper@example.com" }, { id: "stf_admin" }]) {
      expect((await use(args, staff)).error).toMatch(/Only Sarah/);
      expect((await use({ ...args, approval_code }, staff)).error).toMatch(/Only Sarah/);
    }
    env.META_ADS_LOGIN = JSON.stringify({ ...JSON.parse(env.META_ADS_LOGIN), approver: undefined });
    expect((await use(args)).error).toMatch(/view ads only/);
    expect(posts).toHaveLength(0);
  });
  it("pauses, even when every limit is already passed", async () => {
    spent = "5000";
    expect(await approve({ campaign: "Kiwanis Float", action: "pause" })).toMatchObject({ done: true, now: { on: "no" } });
    expect(posts).toEqual([{ id: "1", body: { status: "PAUSED" } }]);
  });
  it("sends budgets in cents and end dates in Arizona time", async () => {
    expect(await approve({ campaign: "1", action: "change", budget: 85.5, end_date: inDays(9) })).toMatchObject({ done: true, now: { budget: "$85.50 in total" } });
    expect(posts).toEqual([{ id: "11", body: { lifetime_budget: "8550", end_time: `${inDays(9)}T23:59:59-07:00` } }]);
  });
  it("puts a shared budget on the campaign and its date on the ad set", async () => {
    await approve({ campaign: "Big Shared", action: "change", budget: 90 });
    expect(posts).toEqual([{ id: "4", body: { lifetime_budget: "9000" } }]);
    expect((await use({ campaign: "Big Shared", action: "change", budget: 80, end_date: inDays(3) })).error).toMatch(/one at a time/);
  });
  it("holds the limit for one campaign, whichever way it is reached", async () => {
    expect((await use({ campaign: "Solaya", action: "change", budget: 100.01 })).error).toMatch(/limit for one campaign is \$100/);
    expect((await use({ campaign: "Big Shared", action: "switch_on" })).error).toMatch(/limit for one campaign/);
    meta[2].adsets.data[0].end_time = end(2);
    expect((await use({ campaign: "Endless Daily", action: "change", end_date: inDays(40) })).error).toMatch(/limit for one campaign/);
    expect(posts).toHaveLength(0);
  });
  it("counts this month's spend and every running ad towards the monthly limit", async () => {
    spent = "200.01"; // + $40 left on Kiwanis + $60 for Solaya = over $300
    expect((await use({ campaign: "Solaya", action: "switch_on" })).error).toMatch(/monthly limit is \$300/);
    spent = "200.00";
    expect((await use({ campaign: "Solaya", action: "switch_on" })).needs_yes).toBe(true);
    expect((await use({ campaign: "Kiwanis Float", action: "change", budget: 100 })).needs_yes).toBe(true);
  });
  it("lets a budget come down when spending is already over", async () => {
    spent = "5000";
    expect((await use({ campaign: "Kiwanis Float", action: "change", budget: 50 })).needs_yes).toBe(true);
    expect((await use({ campaign: "Kiwanis Float", action: "change", budget: 71 })).error).toMatch(/monthly limit/);
  });
  it("checks again after the yes", async () => {
    const args = { campaign: "Solaya", action: "switch_on" };
    const p = await use(args);
    spent = "290";
    expect((await use({ ...args, approval_code: p.approval_code })).error).toMatch(/monthly limit/);
    spent = "50";
    expect((await use({ ...args, campaign: "Kiwanis Float", action: "pause", approval_code: p.approval_code })).error).toMatch(/different from what was shown/);
    meta[1].adsets.data[0].lifetime_budget = "6500";
    expect((await use({ ...args, approval_code: p.approval_code })).error).toMatch(/different from what was shown/);
    expect(posts).toHaveLength(0);
  });
  it("won't switch on an ad with no end, or one where nothing would run", async () => {
    expect((await use({ campaign: "Endless", action: "switch_on" })).error).toMatch(/no end date/);
    expect((await use({ campaign: "Finished", action: "switch_on" })).error).toMatch(/have ended/);
    expect((await use({ campaign: "Finished", action: "change", end_date: inDays(400) })).error).toMatch(/3 months/);
  });
  it("never guesses which campaign, or how to split a budget", async () => {
    expect((await use({ campaign: "Float", action: "pause" })).error).toMatch(/More than one/);
    expect((await use({ campaign: "Two Sets", action: "change", budget: 10 })).error).toMatch(/2 ad sets/);
    expect((await use({ campaign: "Solaya", action: "pause", budget: 10 })).error).toMatch(/only go with/);
  });
  it("changes nothing without limits, and passes on Meta's reason when refused", async () => {
    const args = { campaign: "Solaya", action: "switch_on" };
    const p = await use(args);
    refuse = { code: 100, error_user_msg: "Your card was declined.", message: "SECRETTOKEN" };
    const { error } = await use({ ...args, approval_code: p.approval_code });
    expect(error).toMatch(/Your card was declined/);
    expect(error).not.toContain("SECRETTOKEN");
    env.META_ADS_LOGIN = JSON.stringify({ token: "SECRETTOKEN", account_id: "999" });
    expect((await use({ campaign: "Kiwanis Float", action: "pause" })).error).toMatch(/view ads only/);
  });
});
