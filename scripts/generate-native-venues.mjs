/**
 * Pre-build step. Pulls the NATIVE booking products that the staff tool marked
 * "list on the website" (listed_public = 1) from the live deployment's public
 * endpoint, geocodes each one's address, and writes the snapshot that
 * src/data/locations.ts turns into Google-indexed /locations/<slug> pages.
 *
 *   Source : {NATIVE_VENUES_URL}/booking-api/public-venues  (reads D1 live)
 *   Output : src/data/native-venues.generated.json  (COMMITTED baseline is {})
 *
 * Why over HTTP: a plain `node` build script can't bind to D1 (that only exists
 * in the Workers/Pages runtime), so we read the already-deployed public-venues
 * function. The function's STAFF_DB binding is per-environment, so the preview
 * deploy returns dpb-staff-preview rows and production returns dpb-staff rows —
 * NATIVE_VENUES_URL just has to point at the matching deployment (set in the
 * deploy workflow; defaults to production).
 *
 * Because publishing a venue is a D1 change (no git push), a NEW or changed
 * public venue only appears after the next build — trigger one from the Actions
 * tab (workflow_dispatch) or `gh workflow run deploy-cloudflare.yml`.
 *
 * Resilience (matches generate-seo-data / generate-reviews): the committed
 * snapshot is PRESERVED on any failure (endpoint down, not yet deployed, no
 * Places key). Coordinates are cached per address so repeat builds don't burn
 * geocode calls. A build never breaks because of this step.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, "../src/data/native-venues.generated.json");
const BASE = (process.env.NATIVE_VENUES_URL || "https://desertpaddleboards.com").replace(/\/+$/, "");
const API_KEY = process.env.GOOGLE_PLACES_API_KEY;
const UA = { "User-Agent": "DesertPaddleboards-SEO/1.0" };

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

async function geocode(address) {
  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": API_KEY,
      "X-Goog-FieldMask": "places.location,places.formattedAddress",
    },
    body: JSON.stringify({ textQuery: address, regionCode: "US" }),
  });
  if (!res.ok) throw new Error(`Places searchText HTTP ${res.status}`);
  const json = await res.json();
  const p = json.places?.[0];
  if (!p?.location || typeof p.location.latitude !== "number") return null;
  return { lat: p.location.latitude, lng: p.location.longitude };
}

async function main() {
  const prev = existsSync(OUT) ? readJson(OUT, { venues: [] }) : { venues: [] };
  const prevByProduct = new Map((prev.venues ?? []).map((v) => [v.productId, v]));

  // 1. Fetch the published native venues from the live deployment.
  let raw;
  try {
    const res = await fetch(`${BASE}/booking-api/public-venues`, { headers: UA });
    if (!res.ok) throw new Error(`public-venues HTTP ${res.status}`);
    const json = await res.json();
    raw = Array.isArray(json?.venues) ? json.venues : [];
  } catch (err) {
    console.warn(
      `[native] fetch failed (${err?.message}); keeping committed snapshot (${(prev.venues ?? []).length} venues)`,
    );
    return; // leave the committed file untouched
  }

  // 2. Geocode each address (cached by productId+address; manual/prior coords win).
  const out = [];
  let geocoded = 0;
  for (const v of raw) {
    const address = (v.address || "").trim();
    const cached = prevByProduct.get(v.productId);
    let lat = null;
    let lng = null;
    if (cached && cached.address === address && typeof cached.lat === "number") {
      lat = cached.lat;
      lng = cached.lng; // unchanged — reuse cached coordinates
    } else if (address && API_KEY) {
      try {
        const r = await geocode(address);
        if (r) {
          lat = r.lat;
          lng = r.lng;
          geocoded++;
          console.log(`[native] ${v.slug}: "${address}" → ${r.lat}, ${r.lng}`);
        } else {
          console.warn(`[native] no geocode result for ${v.slug}: "${address}"`);
        }
      } catch (e) {
        console.warn(`[native] geocode failed for ${v.slug}: ${e.message}`);
      }
    } else if (cached && typeof cached.lat === "number") {
      lat = cached.lat; // no key / no address change path — keep whatever we had
      lng = cached.lng;
    }
    out.push({ ...v, address, lat, lng });
  }

  writeFileSync(
    OUT,
    JSON.stringify({ generatedAt: new Date().toISOString(), venues: out }, null, 2) + "\n",
  );
  console.log(
    `[native] ${out.length} published venue(s), ${geocoded} newly geocoded → native-venues.generated.json`,
  );
}

main().catch((e) => {
  console.warn(`[native] ${e.message}; keeping committed snapshot`);
  process.exit(0);
});
