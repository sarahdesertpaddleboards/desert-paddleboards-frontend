/**
 * Facebook and Instagram ads: what they cost and brought in, and careful changes
 * to campaigns that already exist. Anything that could spend more is checked
 * against the limits in the secret, before the preview and again after the yes.
 */
import * as z from "zod/v4";
import { phoenixToday } from "../../../src/lib/phoenix-date.ts";
import { addDays } from "../content.js";
import { HttpError } from "../../staff/http.js";
import { adLimits, changeAd, readAds, requireAdApprover, shownLimits } from "../meta-ads.js";
import { compact, day, gate, money } from "../shared.js";

const FIELDS = "spend,impressions,reach,inline_link_clicks,actions,action_values";
const MOST_ADS = 25;
// The same sale is listed under several names. Take the first one present; never add them up.
const PURCHASE = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"];
const purchases = (list) => {
  const name = PURCHASE.find((type) => list?.some((x) => x.action_type === type));
  return name ? Number(list.find((x) => x.action_type === name).value) : 0;
};
const ACCOUNT_PROBLEM = { 2: "Meta has disabled this ad account", 3: "A payment has failed or is overdue, so ads may have stopped", 7: "Meta is reviewing this ad account", 8: "A payment is waiting to be settled", 9: "A payment is overdue and Meta has given extra time", 100: "This ad account is about to close", 101: "This ad account is closed" };

const DAY = 86_400_000;
const LONGEST_DAYS = 92; // catches a mistyped year
const cents = (value) => Number(value ?? 0);
const ended = (set) => set.end_time && Date.parse(set.end_time) <= Date.now();
const daysLeft = (set) => (set.end_time ? Math.max(1, Math.ceil((Date.parse(set.end_time) - Math.max(Date.now(), Date.parse(set.start_time ?? "") || 0)) / DAY)) : null);

async function loadCampaigns(env) {
  const page = await readAds(env, "/campaigns", {
    fields: "name,status,effective_status,daily_budget,lifetime_budget,budget_remaining,adsets.limit(50){name,status,daily_budget,lifetime_budget,budget_remaining,start_time,end_time}",
    effective_status: JSON.stringify(["ACTIVE", "PAUSED", "IN_PROCESS", "WITH_ISSUES"]), limit: "200",
  });
  return {
    complete: !page.paging?.next,
    list: (page.data ?? []).map((c) => {
      const sets = (c.adsets?.data ?? []).filter((s) => !["DELETED", "ARCHIVED"].includes(s.status));
      return { ...c, sets, live: sets.filter((s) => s.status === "ACTIVE" && !ended(s)) };
    }),
  };
}

/** The most this campaign could still spend if it is on, in cents. No end date counts as 30 days. */
function couldSpend(c) {
  if (!c.live.length) return 0;
  const longest = Math.max(...c.live.map((s) => daysLeft(s) ?? 30));
  if (cents(c.lifetime_budget)) return cents(c.budget_remaining);
  if (cents(c.daily_budget)) return cents(c.daily_budget) * longest;
  return c.live.reduce((n, s) => n + (cents(s.lifetime_budget) ? cents(s.budget_remaining) : cents(s.daily_budget) * (daysLeft(s) ?? 30)), 0);
}

/** Its whole budget: the total, or a daily budget times the days left. */
function wholeBudget(c) {
  if (cents(c.lifetime_budget)) return cents(c.lifetime_budget);
  if (cents(c.daily_budget)) return couldSpend(c);
  return c.live.reduce((n, s) => n + (cents(s.lifetime_budget) || cents(s.daily_budget) * (daysLeft(s) ?? 30)), 0);
}

const budgetWords = (c) => {
  const one = (x) => (cents(x.lifetime_budget) ? `${money(cents(x.lifetime_budget))} in total` : cents(x.daily_budget) ? `${money(cents(x.daily_budget))} a day` : null);
  return one(c) ?? (c.sets.map(one).filter(Boolean).join(" + ") || "not set");
};
const endWords = (c) => {
  const ends = [...new Set(c.sets.map((s) => (s.end_time ? day(s.end_time) : "no end date")))];
  return ends.join(", ") || "no end date";
};
const isOn = (c) => c.status === "ACTIVE" && c.live.length > 0;
const describe = (c) => ({ campaign: c.name, id: c.id, on: isOn(c) ? "yes" : "no", budget: budgetWords(c), ends: endWords(c) });

function findCampaign(list, given) {
  const q = given.trim().toLowerCase();
  for (const test of [(c) => c.id === given.trim(), (c) => c.name.toLowerCase() === q, (c) => q.length >= 3 && c.name.toLowerCase().includes(q)]) {
    const hits = list.filter(test);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) throw new HttpError(409, "ambiguous", `More than one campaign matches "${given}": ${hits.slice(0, 8).map((c) => `${c.name} (${c.id}, ends ${endWords(c)})`).join("; ")}. Ask which one.`);
  }
  throw new HttpError(404, "not_found", `No ad campaign called "${given}".`);
}

export const adsTools = [
  {
    name: "ad_results",
    title: "Facebook and Instagram ad results",
    kind: "read",
    description: "Meta ads (Facebook and Instagram), view-only: what they cost, clicks, and the sales Meta credits to them, against the same number of days before, plus each ad. Same dates as website_traffic. Also lists the campaigns that are on now.",
    input: z.object({ days: z.number().int().min(1).max(90).optional().describe("Full days ending yesterday. Default 7") }),
    async run(t, a) {
      const days = a.days ?? 7;
      const today = phoenixToday();
      const now = { since: addDays(today, -days), until: addDays(today, -1) };
      const before = { since: addDays(today, -2 * days), until: addDays(today, -days - 1) };
      const [account, totals, ads, campaigns] = await Promise.all([
        readAds(t.env, "", { fields: "currency,timezone_name,account_status,spend_cap,amount_spent" }),
        readAds(t.env, "/insights", { level: "account", fields: FIELDS, time_ranges: JSON.stringify([now, before]) }),
        readAds(t.env, "/insights", { level: "ad", fields: `campaign_name,ad_name,${FIELDS}`, time_range: JSON.stringify(now), sort: "spend_descending", limit: String(MOST_ADS) }),
        loadCampaigns(t.env),
      ]);
      const limits = shownLimits(t.env);
      const cash = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: account.currency || "USD" }).format(n || 0);
      // Meta leaves a period out when nothing ran in it.
      const period = (range) => (totals.data ?? []).find((r) => r.date_start === range.since) ?? {};
      const versus = (read, show = (n) => n || 0) => `${show(read(period(now)))} (before: ${show(read(period(before)))})`;
      const number = (field) => (r) => Number(r[field] ?? 0);
      return compact({
        period: `${now.since} to ${now.until}`,
        compared_with: `${before.since} to ${before.until}`,
        account_problem: account.account_status === 1 ? null : ACCOUNT_PROBLEM[account.account_status] ?? "Meta says this ad account isn't fully active",
        spent: versus(number("spend"), cash),
        people_reached: versus(number("reach")),
        link_clicks: versus(number("inline_link_clicks")),
        sales_meta_credits: versus((r) => purchases(r.actions)),
        sales_value_meta_credits: versus((r) => purchases(r.action_values), cash),
        ads: (ads.data ?? []).map((r) => {
          const sold = purchases(r.actions);
          return { campaign: r.campaign_name, ad: r.ad_name, spent: cash(r.spend), link_clicks: number("inline_link_clicks")(r), sales: sold, sales_value: cash(purchases(r.action_values)), cost_per_sale: sold ? cash(r.spend / sold) : null };
        }),
        on_now: campaigns.list.filter(isOn).map(describe),
        sarahs_limits: limits ? `${money(limits.campaign)} for one campaign, ${money(limits.month)} a month for all ads` : null,
        meta_account_cap: cents(account.spend_cap) ? `${money(cents(account.spend_cap) - cents(account.amount_spent))} left before Meta stops all ads` : "none set",
        more_ads: ads.paging?.next ? `Only the ${MOST_ADS} that cost most are listed.` : null,
        time_zone: account.timezone_name && account.timezone_name !== "America/Phoenix" ? `Meta counts days in ${account.timezone_name}` : null,
        note: "Sales here are Meta's own count. It credits people who bought days after clicking or only saw an ad, so it is usually higher than Google Analytics. Show both and never add them together. Recent days can still change.",
      });
    },
  },
  {
    name: "change_ads",
    title: "Pause, switch on or change an ad campaign",
    kind: "approve",
    description: "For a campaign that already exists: pause it, switch it on, or change its budget or end date. Spends real money, within limits set by a person. The amount and dates must come from the user. Can't make new ads. Only Sarah can use it. Asks first.",
    input: z.object({
      campaign: z.string().min(1).max(200).describe("Name or id"),
      action: z.enum(["pause", "switch_on", "change"]),
      budget: z.number().min(1).max(100_000).optional().describe("For change: US dollars. A day or in total, whichever the campaign already uses"),
      end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("For change: last day it runs"),
      approval_code: z.string().optional().describe("Only after the person said yes to the preview"),
    }),
    async run(t, a) {
      requireAdApprover(t.env, t.staff);
      const limits = adLimits(t.env);
      const changing = a.action === "change";
      if (changing !== Boolean(a.budget || a.end_date)) throw new HttpError(400, "bad_change", changing ? "Say the new budget or end date." : "Budget and end date only go with action: change.");
      const [account, { list, complete }, month] = await Promise.all([
        readAds(t.env, "", { fields: "currency,account_status,spend_cap,amount_spent" }),
        loadCampaigns(t.env),
        readAds(t.env, "/insights", { level: "account", fields: "spend", date_preset: "this_month" }),
      ]);
      if (account.currency !== "USD") throw new HttpError(409, "currency", "This ad account isn't in US dollars, so the limits can't be checked. Use Ads Manager.");
      const c = findCampaign(list, a.campaign);

      // Work out what to send, and what the campaign would look like afterwards.
      let target = c.id;
      let send;
      let after;
      if (a.action === "pause") {
        if (c.status !== "ACTIVE") throw new HttpError(409, "already", `${c.name} is already off.`);
        send = { status: "PAUSED" };
        after = { ...c, status: "PAUSED" };
      } else if (a.action === "switch_on") {
        if (c.status === "ACTIVE") throw new HttpError(409, "already", isOn(c) ? `${c.name} is already on.` : `${c.name} is switched on, but everything inside it is off or has ended. Look at it in Ads Manager.`);
        if (!c.live.length) throw new HttpError(409, "nothing_to_run", `Nothing inside ${c.name} would run: its ad sets are off or have ended. Change the end date first, or look at it in Ads Manager.`);
        send = { status: "ACTIVE" };
        after = { ...c, status: "ACTIVE" };
      } else {
        if (c.sets.length !== 1) throw new HttpError(409, "many_sets", `${c.name} has ${c.sets.length} ad sets, so its budget and dates have to be changed in Ads Manager.`);
        const [set] = c.sets;
        const shared = Boolean(cents(c.lifetime_budget) || cents(c.daily_budget)); // budget kept on the campaign, dates on the ad set
        if (shared && a.budget && a.end_date) throw new HttpError(400, "one_at_a_time", "For this campaign, change the budget and the end date one at a time.");
        const holder = shared ? c : set;
        const field = cents(holder.lifetime_budget) ? "lifetime_budget" : "daily_budget";
        const newSet = { ...set };
        after = { ...c };
        send = {};
        if (a.end_date) {
          const today = phoenixToday();
          if (Number.isNaN(Date.parse(a.end_date)) || a.end_date < today || a.end_date > addDays(today, LONGEST_DAYS)) throw new HttpError(400, "bad_date", "The last day has to be from today to 3 months ahead.");
          newSet.end_time = send.end_time = `${a.end_date}T23:59:59-07:00`;
        }
        if (a.budget) {
          const amount = Math.round(a.budget * 100);
          send[field] = String(amount);
          const into = shared ? after : newSet;
          into.budget_remaining = amount - (cents(holder.lifetime_budget) - cents(holder.budget_remaining));
          into[field] = amount;
        }
        if (!(shared && a.budget)) target = set.id;
        after.sets = [newSet];
        after.live = newSet.status === "ACTIVE" && !ended(newSet) ? [newSet] : [];
      }

      // The limits. Pausing always goes through.
      const spent = Math.round(Number(month.data?.[0]?.spend ?? 0) * 100);
      const others = list.filter((x) => x.id !== c.id && x.status === "ACTIVE").reduce((n, x) => n + couldSpend(x), 0);
      const total = spent + others + (after.status === "ACTIVE" ? couldSpend(after) : 0);
      const was = spent + others + (c.status === "ACTIVE" ? couldSpend(c) : 0);
      if (a.action !== "pause") {
        // An inactive ad set still counts at its full budget here.
        const whole = wholeBudget({ ...after, live: after.live.length ? after.live : after.sets });
        const raises = a.action === "switch_on" || whole > wholeBudget({ ...c, live: c.live.length ? c.live : c.sets }) || total > was;
        if (raises && after.status === "ACTIVE" && after.live.some((s) => !s.end_time)) throw new HttpError(409, "no_end", `${c.name} has no end date, so it could spend without stopping. Set an end date first.`);
        if (raises && whole > limits.campaign) throw new HttpError(403, "over_limit", `That would let ${c.name} spend ${money(whole)}. The limit for one campaign is ${money(limits.campaign)}. Only Nick or Sarah can change the limit, outside this chat.`);
        if (raises && after.status === "ACTIVE") {
          if (!complete) throw new HttpError(409, "too_many", "There are too many campaigns to add up safely. Use Ads Manager.");
          if (total > limits.month) throw new HttpError(403, "over_limit", `That could take ad spending to ${money(total)}: ${money(spent)} spent this month, plus what running ads can still spend. The monthly limit is ${money(limits.month)}. Only Nick or Sarah can change the limit, outside this chat.`);
        }
      }

      const ask = await gate(t, "change_ads", a, compact({
        action: { pause: "Pause this campaign", switch_on: "Switch this campaign ON. It starts spending real money", change: "Change this campaign" }[a.action],
        campaign: c.name, id: c.id,
        budget: budgetWords(c) === budgetWords(after) ? budgetWords(c) : `${budgetWords(c)} -> ${budgetWords(after)}`,
        last_day: endWords(c) === endWords(after) ? endWords(c) : `${endWords(c)} -> ${endWords(after)}`,
        on: isOn(after) ? "yes" : "no",
        could_still_spend: isOn(after) ? money(couldSpend(after)) : null,
        all_ads: a.action === "pause" ? null : `Up to ${money(total)} of the ${money(limits.month)} monthly limit`,
        warnings: a.action === "pause" ? [] : [
          account.account_status === 1 ? null : ACCOUNT_PROBLEM[account.account_status] ?? "Meta says this ad account isn't fully active",
          cents(account.spend_cap) ? null : "Meta's own account spending limit isn't set. Setting one in Ads Manager billing is the safest backstop",
        ].filter(Boolean),
      }), { status: c.status, budget: budgetWords(c), sets: c.sets.map((s) => [s.id, s.status, s.end_time]), limits });
      if (ask) return ask;

      await changeAd(t.env, target, send);
      t.log(`Ad campaign ${c.name} (${c.id}): ${a.action}${changing ? ` to ${budgetWords(after)}, ends ${endWords(after)}` : ""}`);
      // Report what Meta now says, not what we asked for.
      const fresh = await loadCampaigns(t.env).then((r) => r.list.find((x) => x.id === c.id), () => null);
      if (!fresh) return { sent_to_meta: true, campaign: c.name, check: "Meta accepted it, but the campaign couldn't be read back. Check it in Ads Manager." };
      const matches = fresh.status === after.status && budgetWords(fresh) === budgetWords(after) && endWords(fresh) === endWords(after);
      return compact({ ...(matches ? { done: true } : { check: "Meta accepted it, but doesn't show the change yet. Check it in Ads Manager." }), now: describe(fresh) });
    },
  },
];
