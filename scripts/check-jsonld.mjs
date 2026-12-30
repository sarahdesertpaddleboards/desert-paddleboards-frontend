/**
 * Post-build check of every page's JSON-LD: run `pnpm check:jsonld` after
 * `pnpm build`. Fails (exit 1) when a <script type="application/ld+json"> isn't
 * valid JSON, uses a @type that isn't on the schema.org list below, or an Event
 * is missing what Google needs for event rich results. Missing recommended
 * fields (endDate, price) are printed as warnings.
 *
 * This checks structure, not meaning: Google's Rich Results Test is still the
 * final word (see docs/seo-checks.md for the after-deploy steps).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";

const DIST = join(dirname(fileURLToPath(import.meta.url)), "../dist");

// Every type the site emits — all real schema.org types (https://schema.org/<Type>).
const SCHEMA_TYPES = new Set([
  "AboutPage", "AdministrativeArea", "Answer", "BlogPosting", "BreadcrumbList",
  "City", "Event", "FAQPage", "GeoCoordinates", "HealthAndBeautyBusiness",
  "ListItem", "Offer", "Organization", "Person", "Place", "PostalAddress",
  "Product", "Question", "Service", "State", "UnitPriceSpecification", "WebSite",
  "LocalBusiness", "AggregateRating", "Review", "Rating", "ImageObject",
  "ItemList", "WebPage", "CollectionPage",
]);
const OFFSET = /T\d{2}:\d{2}(:\d{2})?[+-]\d{2}:\d{2}$/;

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) return walk(full);
    return entry.endsWith(".html") ? [full] : [];
  });
}

const errors = [];
const warnings = [];
let events = 0;
let blocks = 0;

function visit(node, page, ctx) {
  if (Array.isArray(node)) return node.forEach((n) => visit(n, page, ctx));
  if (!node || typeof node !== "object") return;
  const types = [].concat(node["@type"] ?? []);
  for (const t of types) {
    if (!SCHEMA_TYPES.has(t)) errors.push(`${page}: unknown @type "${t}"`);
  }
  if (types.includes("Event")) checkEvent(node, page, ctx);
  for (const [k, v] of Object.entries(node)) if (k !== "@type") visit(v, page, ctx);
}

function checkEvent(e, page, ctx) {
  events++;
  const where = `${page}: Event "${e.name}" ${e.startDate ?? ""}`;
  const need = (cond, msg) => cond || errors.push(`${where}: ${msg}`);
  const want = (cond, msg) => cond || warnings.push(`${where}: ${msg}`);
  need(e.name, "no name");
  need(OFFSET.test(e.startDate ?? ""), "startDate needs a -07:00 style offset");
  if (e.endDate) need(OFFSET.test(e.endDate), "endDate needs an offset");
  want(e.endDate, "no endDate");
  need(e.eventStatus === "https://schema.org/EventScheduled", "eventStatus");
  need(e.eventAttendanceMode === "https://schema.org/OfflineEventAttendanceMode", "eventAttendanceMode");
  need(e.location?.["@type"] === "Place" && e.location?.name, "location Place with a name");
  want(e.location?.address?.streetAddress, "no streetAddress");
  need(e.image, "no image");
  need(e.description, "no description");
  const org = e.organizer;
  need(org && (org.name || ctx.ids.has(org["@id"])), "organizer must name or point at the business node");
  const o = e.offers;
  need(o?.["@type"] === "Offer", "no Offer");
  need(o?.url, "offer has no url");
  need(/^https:\/\/schema\.org\/(InStock|SoldOut)$/.test(o?.availability ?? ""), "offer availability");
  want(o?.price !== undefined, "no price");
  if (o?.price !== undefined) need(o.priceCurrency === "USD", "price without priceCurrency USD");
}

for (const file of walk(DIST)) {
  const page = "/" + relative(DIST, file).replace(/\.html$/, "");
  const html = readFileSync(file, "utf8");
  for (const m of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    blocks++;
    let data;
    try {
      data = JSON.parse(m[1]);
    } catch (err) {
      errors.push(`${page}: invalid JSON (${err.message})`);
      continue;
    }
    const nodes = data["@graph"] ?? [data];
    const ids = new Set(nodes.map((n) => n["@id"]).filter(Boolean));
    visit(nodes, page, { ids });
  }
}

for (const w of warnings) console.warn(`warn  ${w}`);
for (const e of errors) console.error(`ERROR ${e}`);
console.log(`[jsonld] ${blocks} blocks, ${events} Events, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);
