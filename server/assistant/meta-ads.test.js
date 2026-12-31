import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "./content.js";
import { phoenixToday } from "../../src/lib/phoenix-date.ts";
import { TOOLS, runTool } from "./server.js";
import { testDb } from "./testing/d1.js";

const def = TOOLS.find((d) => d.name === "ad_results");
let env;
let calls;
let answer;
const since = (days) => addDays(phoenixToday(), -days);
const sale = (n) => [{ action_type: "link_click", value: "80" }, { action_type: "purchase", value: String(n) }, { action_type: "omni_purchase", value: String(n) }, { action_type: "offsite_conversion.fb_pixel_purchase", value: String(n) }];
const account = { currency: "USD", timezone_name: "America/Phoenix", account_status: 1 };

const good = (url) => {
  if (url.pathname.endsWith("/campaigns")) return Response.json({ data: [] });
  if (!url.pathname.endsWith("/insights")) return Response.json(account);
  if (url.searchParams.get("level") === "account") return Response.json({ data: [{ date_start: since(7), spend: "61.50", reach: "4000", inline_link_clicks: "85", actions: sale(3), action_values: sale(270) }] });
  return Response.json({ data: [
    { campaign_name: "Kiwanis", ad_name: "Reel", spend: "41.50", inline_link_clicks: "60", actions: sale(3), action_values: sale(270) },
    { campaign_name: "Solaya", ad_name: "Photo", spend: "20.00", inline_link_clicks: "25" },
  ] });
};

beforeEach(() => {
  calls = [];
  answer = good;
  env = { META_ADS_LOGIN: JSON.stringify({ token: "SECRETTOKEN", account_id: "123" }) };
  vi.stubGlobal("fetch", async (url, init) => { calls.push({ url: new URL(url), init }); return answer(new URL(url)); });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

const use = async (args = {}) => {
  const res = await runTool(def, { env, db: {}, staff: { id: "x" } }, def.input.strict().parse(args));
  return res.isError ? { error: res.content[0].text } : JSON.parse(res.content[0].text);
};

describe("ad_results", () => {
  it("shows the spending limits only when they are set", async () => {
    expect((await use()).sarahs_limits).toBeUndefined();
    env.META_ADS_LOGIN = JSON.stringify({ token: "SECRETTOKEN", account_id: "123", limits: { campaign: 4000, month: 20000 }, approver: "owner@example.com" });
    expect((await use()).sarahs_limits).toBe("$40 for one campaign, $200 a month for all ads");
  });
  it("counts each sale once and shows a period with no ads as zero", async () => {
    const r = await use();
    expect(r).toMatchObject({ spent: "$61.50 (before: $0.00)", sales_meta_credits: "3 (before: 0)", sales_value_meta_credits: "$270.00 (before: $0.00)" });
    expect(r.ads[0]).toMatchObject({ campaign: "Kiwanis", sales: 3, cost_per_sale: "$13.83" });
    expect(r.ads[1]).toMatchObject({ campaign: "Solaya", sales: 0 });
    expect(r.ads[1].cost_per_sale).toBeUndefined();
    expect(r.account_problem).toBeUndefined();
  });
  it("only reads, only from Meta, and keeps the key out of addresses and answers", async () => {
    const r = await use();
    expect(calls).toHaveLength(4);
    for (const c of calls) {
      expect(c.url.origin).toBe("https://graph.facebook.com");
      expect(c.init.method ?? "GET").toBe("GET");
      expect(c.url.href).not.toContain("SECRETTOKEN");
      expect(c.init.headers.authorization).toBe("Bearer SECRETTOKEN");
    }
    expect(JSON.stringify(r)).not.toContain("SECRETTOKEN");
    const [now, before] = JSON.parse(calls.find((c) => c.url.searchParams.get("level") === "account").url.searchParams.get("time_ranges"));
    expect([now, before]).toEqual([{ since: since(7), until: since(1) }, { since: since(14), until: since(8) }]);
  });
  it("flags a failed payment", async () => {
    answer = (url) => (url.pathname.endsWith("/insights") ? good(url) : Response.json({ ...account, account_status: 3 }));
    expect((await use()).account_problem).toMatch(/payment has failed/);
  });
  it("explains each thing that can go wrong", async () => {
    const fail = (code) => () => Response.json({ error: { code, message: "SECRETTOKEN" } }, { status: 400 });
    for (const [code, words] of [[190, /make a new one/], [200, /isn't allowed to see/], [10, /isn't allowed to see/], [17, /too many requests/], [80000, /too many requests/], [1, /Try again shortly/]]) {
      answer = fail(code);
      const { error } = await use();
      expect(error).toMatch(words);
      expect(error).not.toContain("SECRETTOKEN");
    }
    env.META_ADS_LOGIN = "{ half";
    expect((await use()).error).toMatch(/saved incorrectly/);
    env.META_ADS_LOGIN = "";
    expect((await use()).error).toMatch(/aren't connected yet/);
  });
});
