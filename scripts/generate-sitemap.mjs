/**
 * Post-build step: scan the built dist/ folder for pre-rendered .html pages
 * and write dist/sitemap.xml + dist/robots.txt. Driving it off the actual
 * built files means the sitemap always matches what shipped — no hardcoded
 * route list to drift out of sync: every /locations page and city page
 * (/phoenix-sound-bath etc.) that builds is listed.
 *
 * It also fails the build if a built page is the source of a redirect in
 * public/_redirects (e.g. an old "soundbath" URL, or a retired venue that was
 * restored): Cloudflare would redirect visitors away from that page, so it
 * must not be in the sitemap, and the redirect line needs removing.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, relative } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST = join(__dirname, "../dist");
const SITE_URL = "https://desertpaddleboards.com";

// Pages that should not be indexed / listed.
const EXCLUDE = [
  /^admin(\/|$)/,
  /^admin-login$/,
  /^staff(\/|$)/, // staff scheduling tool — private, noindexed
  /^success$/,
  /^guides\/.*thank-you$/,
  /^404$/,
  /^mockups(\/|$)/, // temporary design mockups, never index
  /^membership$/, // not currently offered — noindexed
  /^locations\/santa-paddle-tempe-town-lake$/, // duplicate of /santa-paddle (canonical points there)
];

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) files.push(...walk(full));
    else if (entry.endsWith(".html")) files.push(full);
  }
  return files;
}

function toRoute(htmlPath) {
  let rel = relative(DIST, htmlPath).replace(/\\/g, "/").replace(/\.html$/, "");
  if (rel === "index") return "/";
  rel = rel.replace(/\/index$/, "");
  return `/${rel}`;
}

// A page that tells crawlers not to index it (<Seo noindex />) never belongs
// in the sitemap, even if nobody remembered to add it to EXCLUDE.
const isNoindex = (htmlPath) =>
  /<meta[^>]*name="robots"[^>]*content="[^"]*noindex/i.test(readFileSync(htmlPath, "utf8"));

// Exact-path sources in public/_redirects (wildcard rules are skipped).
const redirectSources = new Set(
  readFileSync(join(__dirname, "../public/_redirects"), "utf8")
    .split("\n")
    .map((line) => line.trim().split(/\s+/)[0])
    .filter((from) => from && from.startsWith("/") && !from.includes("*") && !from.includes(":")),
);

const routes = [
  ...new Set(
    walk(DIST)
      .filter((f) => !isNoindex(f))
      .map(toRoute)
      .filter((r) => !EXCLUDE.some((re) => re.test(r.replace(/^\//, "")))),
  ),
].sort();

const shadowed = routes.filter((r) => redirectSources.has(r));
if (shadowed.length > 0) {
  console.error(
    `[sitemap] These pages build but public/_redirects sends visitors away from them:\n  ${shadowed.join("\n  ")}\nRemove their redirect lines (or stop building the pages).`,
  );
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const urls = routes
  .map(
    (r) =>
      `  <url>\n    <loc>${SITE_URL}${r === "/" ? "/" : r}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${r === "/" ? "daily" : "weekly"}</changefreq>\n    <priority>${r === "/" ? "1.0" : "0.7"}</priority>\n  </url>`,
  )
  .join("\n");

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;

writeFileSync(join(DIST, "sitemap.xml"), sitemap);

const robots = `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /admin-login\nDisallow: /staff\nDisallow: /success\nDisallow: /guides/black-canyon/thank-you\nDisallow: /downloads/\n\n# AI assistants: plain-text site guide at ${SITE_URL}/llms.txt\nSitemap: ${SITE_URL}/sitemap.xml\n`;
writeFileSync(join(DIST, "robots.txt"), robots);

console.log(`[sitemap] wrote ${routes.length} urls to dist/sitemap.xml + robots.txt`);
