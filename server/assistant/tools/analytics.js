/** How the website is doing. Read-only. */
import * as z from "zod/v4";
import { phoenixToday } from "../../../src/lib/phoenix-date.ts";
import { runReports } from "../analytics.js";
import { addDays } from "../content.js";
import { compact } from "../shared.js";

const ACTIONS = { book_click: "pressed_book", city_register_click: "pressed_city_register", generate_lead: "sent_an_enquiry", shop_click: "pressed_buy_in_shop" };
const metrics = (...names) => names.map((name) => ({ name }));
const dims = (...names) => names.map((name) => ({ name }));
const most = (metricName) => [{ metric: { metricName }, desc: true }];

export const analyticsTools = [
  {
    name: "website_traffic",
    title: "Website visits and sales",
    kind: "read",
    description: "Google Analytics for the website: visits, where they came from, top pages, booking clicks, and the bookings and revenue FareHarbor reports to Analytics. Compares with the same number of days before. Not social media reach or reel views.",
    input: z.object({ days: z.number().int().min(1).max(90).optional().describe("Full days ending yesterday. Default 7") }),
    async run(t, a) {
      const days = a.days ?? 7;
      const today = phoenixToday();
      const now = { startDate: addDays(today, -days), endDate: addDays(today, -1), name: "now" };
      const before = { startDate: addDays(today, -2 * days), endDate: addDays(today, -days - 1), name: "before" };
      const [totals, channels, sources, pages, actions] = await runReports(t.env, [
        { dateRanges: [now, before], metrics: metrics("sessions", "totalUsers", "ecommercePurchases", "purchaseRevenue") },
        { dateRanges: [now, before], dimensions: dims("sessionDefaultChannelGroup"), metrics: metrics("sessions", "ecommercePurchases", "purchaseRevenue"), limit: "60" },
        { dateRanges: [now], dimensions: dims("sessionSourceMedium"), metrics: metrics("sessions", "ecommercePurchases", "purchaseRevenue"), orderBys: most("sessions"), limit: "8" },
        {
          dateRanges: [now], dimensions: dims("pagePath"), metrics: metrics("screenPageViews"), orderBys: most("screenPageViews"), limit: "8",
          dimensionFilter: { filter: { fieldName: "hostName", stringFilter: { matchType: "ENDS_WITH", value: "desertpaddleboards.com" } } },
        },
        {
          dateRanges: [now, before], dimensions: dims("eventName"), metrics: metrics("eventCount"),
          dimensionFilter: { filter: { fieldName: "eventName", inListFilter: { values: Object.keys(ACTIONS) } } },
        },
      ]);
      const cash = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: totals.currency || "USD", maximumFractionDigits: 0 }).format(n || 0);
      const pick = (rows, range, match = () => true) => rows.find((r) => r.dateRange === range && match(r)) ?? {};
      const versus = (rows, field, match, show = (n) => n || 0) => `${show(pick(rows, "now", match)[field])} (before: ${show(pick(rows, "before", match)[field])})`;
      const names = [...new Set(channels.rows.map((r) => r.sessionDefaultChannelGroup))];
      const size = (name) => pick(channels.rows, "now", (r) => r.sessionDefaultChannelGroup === name).sessions ?? 0;
      return compact({
        period: `${now.startDate} to ${now.endDate}`,
        compared_with: `${before.startDate} to ${before.endDate}`,
        visits: versus(totals.rows, "sessions"),
        people: versus(totals.rows, "totalUsers"),
        bookings_and_sales: versus(totals.rows, "ecommercePurchases"),
        revenue: versus(totals.rows, "purchaseRevenue", undefined, cash),
        came_from: names.sort((x, y) => size(y) - size(x)).slice(0, 8).map((name) => {
          const match = (r) => r.sessionDefaultChannelGroup === name;
          return { channel: name, visits: versus(channels.rows, "sessions", match), sales: versus(channels.rows, "ecommercePurchases", match), revenue: versus(channels.rows, "purchaseRevenue", match, cash) };
        }),
        top_sources: sources.rows.map((r) => ({ source: r.sessionSourceMedium, visits: r.sessions, sales: r.ecommercePurchases || null, revenue: r.purchaseRevenue ? cash(r.purchaseRevenue) : null })),
        top_pages: pages.rows.map((r) => ({ page: r.pagePath, views: r.screenPageViews })),
        actions: Object.fromEntries(Object.entries(ACTIONS).map(([event, label]) => [label, versus(actions.rows, "eventCount", (r) => r.eventName === event)])),
        time_zone: totals.timeZone && totals.timeZone !== "America/Phoenix" ? `Analytics counts days in ${totals.timeZone}` : null,
        incomplete: [totals, channels, sources, pages, actions].some((r) => r.partial) ? "Google held back or estimated some small numbers." : null,
        note: "Bookings and revenue are what reached Analytics: people who block tracking, and phone or in-person sales, are missing. FareHarbor and Square have the true totals. Yesterday's figures can still rise a little.",
      });
    },
  },
];
