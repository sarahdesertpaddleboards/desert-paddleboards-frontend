import { generateKeyPairSync, verify } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetToken } from "./analytics.js";
import { TOOLS, runTool } from "./server.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const def = TOOLS.find((d) => d.name === "website_traffic");
let env;
let calls;
let answer;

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
  env = { GA4_PROPERTY_ID: "123", GA4_SERVICE_ACCOUNT: JSON.stringify({ client_email: "robot@demo.invalid", private_key: privateKey, token_uri: "https://evil.test/token" }) };
  vi.stubGlobal("fetch", async (url, init) => {
    calls.push({ url: String(url), init });
    return String(url).includes("oauth2") ? Response.json({ access_token: "tok", expires_in: 3600 }) : answer();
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
  it("signs in properly, view-only, and only ever with Google", async () => {
    await use();
    const [h, p, sig] = new URLSearchParams(calls[0].init.body).get("assertion").split(".");
    expect(verify("RSA-SHA256", Buffer.from(`${h}.${p}`), publicKey, Buffer.from(sig, "base64url"))).toBe(true);
    expect(JSON.parse(Buffer.from(p, "base64url"))).toMatchObject({ scope: "https://www.googleapis.com/auth/analytics.readonly", iss: "robot@demo.invalid" });
    expect(calls.map((c) => new URL(c.url).hostname)).toEqual(["oauth2.googleapis.com", "analyticsdata.googleapis.com"]);
    await use();
    expect(calls).toHaveLength(3);
  });
  it("explains each thing that can be missing, without leaking the key", async () => {
    const denied = (reason) => () => Response.json({ error: { status: "PERMISSION_DENIED", details: reason ? [{ reason }] : [] } }, { status: 403 });
    answer = denied("SERVICE_DISABLED");
    expect((await use()).error).toMatch(/isn't switched on/);
    answer = denied();
    expect((await use()).error).toMatch(/as a Viewer/);
    forgetToken();
    env.GA4_SERVICE_ACCOUNT = "{ half a file";
    expect((await use()).error).toMatch(/saved incorrectly/);
    env.GA4_SERVICE_ACCOUNT = JSON.stringify({ client_email: "r@demo.invalid", private_key: "-----BEGIN PRIVATE KEY-----\nnope\n-----END PRIVATE KEY-----" });
    const bad = (await use()).error;
    expect(bad).toMatch(/saved incorrectly/);
    expect(bad).not.toContain("nope");
    env.GA4_SERVICE_ACCOUNT = "";
    expect((await use()).error).toMatch(/isn't connected yet/);
  });
});
