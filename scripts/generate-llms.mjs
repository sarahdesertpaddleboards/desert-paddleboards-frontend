/**
 * Post-build step (runs after generate-sitemap): write dist/llms.txt — a
 * plain-Markdown guide for AI assistants/agents (ChatGPT, Claude, Perplexity…)
 * per the llms.txt convention (https://llmstxt.org).
 *
 * Everything is read from what actually shipped — the sitemap, each built
 * page's <title>/meta description, the FAQPage JSON-LD on /faq, and the
 * FareHarbor build data — so it never drifts from the site.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST = join(__dirname, "../dist");
const DATA = join(__dirname, "../src/data");
const SITE_URL = "https://desertpaddleboards.com";

const decode = (s) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();

function htmlFor(route) {
  const base = route === "/" ? "index" : route.replace(/^\//, "");
  for (const p of [`${base}.html`, `${base}/index.html`]) {
    const full = join(DIST, p);
    if (existsSync(full)) return readFileSync(full, "utf8");
  }
  return "";
}

function pageInfo(route) {
  const html = htmlFor(route);
  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1];
  const desc =
    html.match(/<meta[^>]*name="description"[^>]*content="([^"]*)"/i)?.[1] ??
    html.match(/<meta[^>]*content="([^"]*)"[^>]*name="description"/i)?.[1];
  return {
    route,
    title: title ? decode(title).replace(/\s*[|–-]\s*Desert Paddleboards\s*$/i, "") : route,
    desc: desc ? decode(desc) : "",
  };
}

// Routes = exactly what's in the sitemap (already excludes noindex/private).
const sitemap = readFileSync(join(DIST, "sitemap.xml"), "utf8");
const routes = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) =>
  m[1].replace(SITE_URL, "") || "/",
);

const line = (p) =>
  `- [${p.title}](${SITE_URL}${p.route === "/" ? "/" : p.route})${p.desc ? `: ${p.desc}` : ""}`;

const groups = { main: [], locations: [], blog: [], more: [] };
const MAIN = ["/", "/locations", "/calendar", "/faq", "/about", "/contact", "/gift", "/private-events", "/community-events", "/rentals", "/coaching", "/shop"];
for (const r of routes) {
  const p = pageInfo(r);
  if (MAIN.includes(r)) groups.main.push(p);
  else if (r.startsWith("/locations/")) groups.locations.push(p);
  else if (r.startsWith("/blog/")) groups.blog.push(p);
  else groups.more.push(p);
}
groups.main.sort((a, b) => MAIN.indexOf(a.route) - MAIN.indexOf(b.route));

// FAQ — from the FAQPage JSON-LD baked into /faq.
let faq = [];
for (const m of htmlFor("/faq").matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
  try {
    const json = JSON.parse(m[1]);
    const nodes = json["@graph"] ?? [json];
    for (const n of nodes) {
      if (n["@type"] === "FAQPage") {
        faq = n.mainEntity.map((q) => ({ q: q.name, a: q.acceptedAnswer?.text ?? "" }));
      }
    }
  } catch {
    /* ignore malformed blocks */
  }
}

// Upcoming sessions — FareHarbor build snapshot (live times are on /calendar).
let upcoming = [];
try {
  const { sessions = [] } = JSON.parse(readFileSync(join(DATA, "upcoming.generated.json"), "utf8"));
  const { items = [] } = JSON.parse(readFileSync(join(DATA, "fareharbor-items.generated.json"), "utf8"));
  const names = new Map(items.map((i) => [i.itemId, i.name]));
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const now = Date.now();
  upcoming = sessions
    .filter((s) => new Date(s.startAt).getTime() > now && names.has(s.itemId))
    .slice(0, 20)
    .map((s) => `- ${fmt.format(new Date(s.startAt))} (Arizona time): ${names.get(s.itemId)}${s.isSoldOut ? " — sold out (waitlist)" : ""}`);
} catch {
  /* data not generated — skip the section */
}

const out = `# Desert Paddleboards

> Arizona's original floating sound bath. Guests float on extra-wide, stable paddleboards in resort, rooftop and city pools while live musicians play crystal singing bowls, gongs and chimes. Also stand-up paddleboarding (SUP), board rentals, private events and community classes across Phoenix, Scottsdale, Mesa, Tempe, Chandler, Gilbert and Sedona.

Key facts for assistants:

- Business type: consumer wellness / water-experience company, mobile (no public storefront). Owner: Sarah.
- Booking: every public session is booked online through FareHarbor from the venue's page on this site (${SITE_URL}/locations) or the live calendar (${SITE_URL}/calendar). Pick a venue and date and book online.
- No experience needed. Basic swimming ability is recommended but not required; life vests on request.
- Private events, corporate and group bookings: ${SITE_URL}/private-events or ${SITE_URL}/contact.
- Gift cards: ${SITE_URL}/gift
- Phone: 602-456-0884 · Email: sarah@desertpaddleboards.com
- Instagram: https://www.instagram.com/desertpaddleboards/
- Times are Arizona time (MST, UTC-7, no daylight saving).

## Main pages

${groups.main.map(line).join("\n")}

## Venues & experiences

${groups.locations.map(line).join("\n")}
${
  upcoming.length
    ? `
## Upcoming sessions (snapshot at build time — check ${SITE_URL}/calendar for live availability)

${upcoming.join("\n")}
`
    : ""
}${
  faq.length
    ? `
## FAQ

${faq.map((f) => `### ${f.q}\n\n${f.a}`).join("\n\n")}
`
    : ""
}${
  groups.blog.length
    ? `
## Blog

${groups.blog.map(line).join("\n")}
`
    : ""
}
## Optional

${groups.more.map(line).join("\n")}
- [Sitemap](${SITE_URL}/sitemap.xml)
`;

writeFileSync(join(DIST, "llms.txt"), out);
console.log(
  `[llms] wrote dist/llms.txt (${routes.length} pages, ${faq.length} FAQs, ${upcoming.length} upcoming sessions)`,
);
