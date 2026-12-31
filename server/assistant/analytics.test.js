import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetToken } from "./analytics.js";
import { TOOLS, runTool } from "./server.js";

const def = TOOLS.find((d) => d.name === "website_traffic");
let env;
let calls;
let answer;
let signIn;

const report = (dimensions, metrics, rows, metadata = {}) => ({
  dimensionHeaders: dimensions.map((name) => ({ name })), metricHeaders: metrics.map((name) => ({ name })), metadata: { currencyCode: "USD", timeZone: "America/Phoenix", ...metadata },
  rows: rows.map(([d, m]) => ({ dimensionValues: d.map((value) => ({ value })), metricValues: m.map((value) => ({ value: String(value) })) })),
});
const good = () => ({ reports: [
  report(["dateRange"], ["sessions", "totalUsers", "ecommercePurchases", "purchaseRevenue"], [[["now"], [1200, 900, 30, 2250.4]], [["before"], [1000, 800, 24, 1800]]]),
  report(["sessionDefaultChannelGroup", "dateRange"], ["sessions", "ecommercePurchases", "purchaseRevenue"], [[["Direct", "now"], [300, 5, 400]], [["Organic Social", "now"], [700, 20, 1500]], [["Organic Social", "before"], [500, 12, 900]], [["Email", "before"], [40, 1, 75]]]),
  report(["sessionSourceMedium"], ["sessions", "ecommercePurchases", "purchaseRevenue"], [[["instagram / social"], [600, 18, 1350]]]),
  report(["pagePath"], ["screenPageViews"], [[["/"], [800]]]),
  report(["eventName", "dateRange"], ["eventCount"], [[["book_click", "now"], [90]]]),
] });

beforeEach(() => {
  forgetToken();
  calls = [];
  answer = () => Response.json(good());
  signIn = () => Response.json({ access_token: "tok", expires_in: 3600 });
  env = { GA4_PROPERTY_ID: "123", GOOGLE_ANALYTICS_LOGIN: JSON.stringify({ client_id: "cid", client_secret: "csecret", refresh_token: "rtoken", token_uri: "https://evil.test/token" }) };
  vi.stubGlobal("fetch", async (url, init) => {
    calls.push({ url: String(url), init });
    return String(url).includes("oauth2") ? signIn() : answer();
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

const use = async (args = {}) => {
  const res = await runTool(def, { env, db: {}, staff: { id: "x" } }, def.input.strict().parse(args));
  return res.isError ? { error: res.content[0].text } : JSON.parse(res.content[0].text);
};

describe("website_traffic", () => {
  it("compares two equal, touching periods and doesn't invent missing numbers", async () => {
    const r = await use({ days: 7 });
    expect(r).toMatchObject({ visits: "1200 (before: 1000)", revenue: "$2,250 (before: $1,800)", bookings_and_sales: "30 (before: 24)" });
    expect(r.came_from[0]).toMatchObject({ channel: "Organic Social", visits: "700 (before: 500)" });
    expect(r.came_from.find((c) => c.channel === "Email").visits).toBe("0 (before: 40)");
    expect(r.actions).toMatchObject({ pressed_book: "90 (before: 0)" });
    const [now, before] = JSON.parse(calls[1].init.body).requests[0].dateRanges;
    const span = (x) => (Date.parse(x.endDate) - Date.parse(x.startDate)) / 86_400_000 + 1;
    expect([span(now), span(before)]).toEqual([7, 7]);
    expect(Date.parse(now.startDate) - Date.parse(before.endDate)).toBe(86_400_000);
    expect(JSON.parse(calls[1].init.body).requests).toHaveLength(5);
  });
  it("signs in only with Google, and reuses the sign-in", async () => {
    await use();
    expect(Object.fromEntries(new URLSearchParams(calls[0].init.body))).toEqual({ grant_type: "refresh_token", client_id: "cid", client_secret: "csecret", refresh_token: "rtoken" });
    expect(calls.map((c) => new URL(c.url).hostname)).toEqual(["oauth2.googleapis.com", "analyticsdata.googleapis.com"]);
    await use();
    expect(calls).toHaveLength(3);
  });
  it("explains each thing that can be missing, without leaking the key", async () => {
    const denied = (reason) => () => Response.json({ error: { status: "PERMISSION_DENIED", details: reason ? [{ reason }] : [] } }, { status: 403 });
    answer = denied("SERVICE_DISABLED");
    expect((await use()).error).toMatch(/isn't switched on/);
    answer = denied();
    expect((await use()).error).toMatch(/can't see the website's Analytics/);
    forgetToken();
    signIn = () => Response.json({ error: "invalid_grant" }, { status: 400 });
    const refused = (await use()).error;
    expect(refused).toMatch(/run the Analytics helper again/);
    expect(refused).not.toMatch(/csecret|rtoken/);
    signIn = () => new Response("oops", { status: 503 });
    expect((await use()).error).toMatch(/Try again shortly/);
    env.GOOGLE_ANALYTICS_LOGIN = "{ half a file";
    expect((await use()).error).toMatch(/saved incorrectly/);
    env.GOOGLE_ANALYTICS_LOGIN = "";
    expect((await use()).error).toMatch(/isn't connected yet/);
  });
});
