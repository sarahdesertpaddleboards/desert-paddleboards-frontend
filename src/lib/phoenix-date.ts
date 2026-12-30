/**
 * Arizona calendar-day helpers, and the one rule for which dates the site
 * shows: a date earlier than TODAY in Phoenix is hidden everywhere (venue
 * cards, "Upcoming dates", calendar, map, JSON-LD); today and later stay. The
 * data itself is never deleted, past dates just stop rendering.
 *
 * The site is prerendered, so `now` at build time decides what's in the static
 * HTML; the browser re-applies the same rule on load. A daily rebuild keeps the
 * two in step (see docs/daily-rebuild.md).
 *
 * No React, browser APIs or "@/" imports: Cloudflare Functions and Node
 * scripts import this too.
 */

export const TZ = "America/Phoenix";

const dateKeyFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** YYYY-MM-DD key in Arizona time. */
export function dateKey(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : dateKeyFmt.format(d);
}

/** Today's YYYY-MM-DD in Arizona time. */
export function phoenixToday(now: number = Date.now()): string {
  return dateKeyFmt.format(new Date(now));
}

/** Is this session dated today or later (Arizona time)? Unparseable dates are not. */
export function isUpcoming(iso: string, now: number = Date.now()): boolean {
  if (Number.isNaN(Date.parse(iso))) return false;
  return dateKey(iso) >= phoenixToday(now);
}
