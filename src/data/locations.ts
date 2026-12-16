/**
 * FareHarbor experiences — single source of truth for /locations pages.
 *
 * HOW THIS WORKS (catalog + editorial overlay):
 *  - The live ITEM CATALOG (venue, city, coords, image, visibility flags)
 *    comes from FareHarbor's public API, snapshotted at build time into
 *    `fareharbor-items.generated.json` by scripts/generate-seo-data.mjs.
 *  - The EDITORIAL OVERLAY below holds only what humans own and FareHarbor
 *    can't give us cleanly: SEO slug, clean title, evergreen blurb, the
 *    `kind`, and `featured`. Overlay values win over catalog values.
 *  - `experiences` is the merge of the two, filtered to fixed-location
 *    sound bath/class venues. A NEW fixed-location venue added in FareHarbor
 *    appears on the site automatically (with a derived title/blurb) even
 *    before anyone writes an overlay for it — see AUTO-SURFACED below.
 *
 * Honoring visibility: items flagged Unlisted/Private/Archived/retail in
 * FareHarbor are excluded — even if they have an overlay entry. So unlisting
 * a venue in the dashboard removes it from the site on the next build.
 *
 * IMPORTANT — content model:
 *  - `blurb` is EVERGREEN copy and is currently DRAFT. Sarah should
 *    review/refine. Do NOT paste FareHarbor's date-specific headlines here
 *    ("Join us June 6th!") — those go stale weekly. Live dates/availability/
 *    pricing come from the FareHarbor embed at booking time, not this file.
 *  - `image` defaults to FareHarbor's CDN (via the catalog). An overlay
 *    `image` overrides it when we have a deliberately chosen shot.
 *    TODO (pre-launch): self-host these for performance + reliability.
 */
import catalogJson from "./fareharbor-items.generated.json";
import nativeJson from "./native-venues.generated.json";

export const FAREHARBOR_SHORTNAME = "desertpaddleboards";

/**
 * Lightframe booking URL for a FareHarbor item — untagged. Links rendered on
 * the page wrap it in fareHarborUrl() (src/lib/utm.ts) to add UTMs.
 */
export function fareHarborBookUrl(itemId: number): string {
  return `https://fareharbor.com/embeds/book/${FAREHARBOR_SHORTNAME}/items/${itemId}/?full-items=yes`;
}

/** FareHarbor gift-certificate item + its purchase flow. */
export const GIFT_CERTIFICATE_ITEM_ID = 573676;
export const GIFT_CERTIFICATE_URL = `${fareHarborBookUrl(GIFT_CERTIFICATE_ITEM_ID)}&flow=173629`;

export type ExperienceKind = "soundbath" | "class" | "membership" | "private";

export interface Experience {
  /** FareHarbor item pk */
  itemId: number;
  slug: string;
  /** Short display title (no dates) */
  title: string;
  /** Host venue, e.g. "Canopy by Hilton" ("" if none) */
  venue: string;
  city: string;
  state: string;
  /** Venue coordinates (from FareHarbor primary_location) for the map + distance */
  lat: number;
  lng: number;
  /** Full street address (from the catalog), for "Get directions". "" if none. */
  address: string;
  /** Street line only (e.g. "848 North Horne"), for Event schema. "" if none. */
  street: string;
  /** ZIP code, for Event schema. "" if none. */
  postalCode: string;
  /** Google Place ID (from the catalog) — pinpoints the venue in Maps. "" if none. */
  placeId: string;
  kind: ExperienceKind;
  /** Evergreen description — DRAFT, pending Sarah's review */
  blurb: string;
  /** Image URL (FareHarbor CDN by default; TODO: self-host) */
  image: string;
  featured?: boolean;
  /** True when this venue has no editorial overlay yet (auto-surfaced from FareHarbor). */
  needsCuration?: boolean;
  /** Per-person ticket price in USD, for Event JSON-LD offers (see TICKET_PRICES_USD). */
  price?: number;
}

// ---------------------------------------------------------------------------
// Catalog (generated)
// ---------------------------------------------------------------------------

interface CatalogItem {
  itemId: number;
  name: string;
  isUnlisted: boolean;
  isRetail: boolean;
  venue: string;
  city: string;
  state: string;
  street: string;
  postalCode: string;
  googlePlaceId: string;
  lat: number | null;
  lng: number | null;
  image: string;
}

const catalog: CatalogItem[] = (catalogJson.items ?? []) as CatalogItem[];
const byId = new Map(catalog.map((c) => [c.itemId, c]));

/**
 * Fixed-location venues whose FareHarbor primary_location has no lat/lng, so
 * the coords heuristic would miss them. Aji Spa's coords are supplied here.
 * Keep in sync with FORCE_LOCATION_IDS in scripts/generate-seo-data.mjs.
 */
const FORCE_LOCATION_IDS = new Set<number>([626146, 746500]);

/**
 * Venues to hide from the site even though FareHarbor still lists them.
 * (Sarah should also unlist/archive these in FareHarbor so they stop taking
 * bookings — this just removes them from the website.)
 */
const EXCLUDED_ITEM_IDS = new Set<number>([
  655636, // SwimHaus (Gilbert) — nothing scheduled in the near future (Shellie, Aug 2026)
  146502, // Santa Paddle — an annual event, featured via city-classes.json + /santa-paddle
  642745, // Westin Kierland Resort & Spa — pulled Nov 2026 (Sarah). Its Dec 3
  //         date was already gone from FareHarbor; Nov 19 was the last one.
  //         Sarah is cancelling that date in FareHarbor so it stops booking.
  // (Arizona Grand Resort & Spa, 714583, was hidden Jun 2026 but is running
  //  again as of Jul 2026 — restored.)
]);

/** Is this catalog item a fixed-location experience the site should surface? */
function isLocationCatalogItem(c: CatalogItem): boolean {
  if (EXCLUDED_ITEM_IDS.has(c.itemId)) return false;
  if (c.isUnlisted || c.isRetail) return false;
  return (c.lat !== null && c.lng !== null) || FORCE_LOCATION_IDS.has(c.itemId);
}

// ---------------------------------------------------------------------------
// Editorial overlay
// ---------------------------------------------------------------------------

/** Human-owned metadata for a venue. Everything else comes from the catalog. */
interface Overlay {
  itemId: number;
  slug: string;
  title: string;
  blurb: string;
  kind?: ExperienceKind; // default "soundbath"
  /** Override the catalog venue name (e.g. nicer formatting). */
  venue?: string;
  /** Override the catalog city (e.g. FareHarbor has it wrong). */
  city?: string;
  /** Override coords (used when FareHarbor has none). */
  lat?: number;
  lng?: number;
  /** Override the catalog image with a deliberately chosen shot. */
  image?: string;
  featured?: boolean;
}

/**
 * Curated venues, in display order. The 8 venues without an explicit `image`
 * use FareHarbor's catalog image. Blurbs are DRAFT — Sarah to review.
 */
const LOCATION_OVERLAYS: Overlay[] = [
  {
    itemId: 746500,
    slug: "paddleboard-yoga-mulberry-mesa",
    title: "Paddleboard Yoga",
    venue: "Mulberry Community",
    city: "Mesa",
    // FareHarbor has no location set on this item, so it would never surface.
    // Coords borrowed from the Mulberry sound bath item (648798) — same pool.
    lat: 33.368099,
    lng: -111.605824,
    kind: "class",
    blurb:
      "Paddleboard yoga on the water at Mulberry in Mesa — a floating flow that's gentler than it looks, and a lot more fun than a mat on dry land.",
  },
  {
    itemId: 714583,
    slug: "resort-floating-soundbath-arizona-grand-phoenix",
    title: "Resort Floating Sound Bath",
    venue: "Arizona Grand Resort",
    blurb:
      "A resort floating sound bath at the Arizona Grand in Phoenix — drift on the water while live sound carries you.",
  },
  {
    itemId: 709135,
    slug: "floating-soundbath-canopy-hilton-tempe",
    title: "Rooftop Floating Sound Bath",
    venue: "Canopy by Hilton",
    blurb:
      "Float weightlessly on the water as live sound washes over you, high above the city on the Canopy by Hilton rooftop pool in Tempe.",
    image: "/venues/canopy-hilton.jpg",
    featured: true,
  },
  {
    itemId: 627535,
    slug: "sunset-floating-soundbath-skyline-pool-mesa",
    title: "Floating Sound Bath",
    venue: "Skyline Pool",
    blurb:
      "The Floating Nap™ — as seen on TikTok. A sunset soundbath on the water at Skyline Pool in Mesa.",
    image: "/venues/skyline-pool.jpg",
    featured: true,
  },
  {
    itemId: 725981,
    slug: "floating-soundbath-hotel-adeline-scottsdale",
    title: "Floating Sound Bath",
    venue: "Hotel Adeline",
    blurb:
      "A floating meditation set to live music at Hotel Adeline in Scottsdale — drift, breathe, and let go.",
    image: "/venues/hotel-adeline.jpg",
  },
  {
    itemId: 728366,
    slug: "floating-soundbath-doubletree-gilbert",
    title: "Floating Sound Bath",
    venue: "DoubleTree by Hilton",
    blurb:
      "Unwind on the water with a floating meditation and live music at the DoubleTree by Hilton in Gilbert.",
    image: "/venues/doubletree.jpg",
  },
  {
    itemId: 578969,
    slug: "floating-soundbath-jw-marriott-desert-ridge-phoenix",
    title: "Resort Floating Sound Bath",
    venue: "JW Marriott Desert Ridge — Revive Spa",
    blurb:
      "A spa-day sound bath at the Revive Spa pool, JW Marriott Desert Ridge in Phoenix. Float, restore, and reset.",
    image: "/venues/jw-marriott.jpg",
  },
  {
    itemId: 626146,
    slug: "floating-soundbath-aji-spa-sheraton-grand-chandler",
    title: "Resort Floating Sound Bath",
    venue: "Aji Spa — Sheraton Grand at Wild Horse Pass",
    city: "Chandler",
    // FareHarbor has no coords for Aji; set manually (Wild Horse Pass).
    lat: 33.266258,
    lng: -111.9930353,
    blurb:
      "A serene floating sound bath at Aji Spa, Sheraton Grand at Wild Horse Pass — desert calm on the water.",
    image: "/venues/aji-spa.jpg",
  },
  {
    itemId: 636156,
    slug: "floating-soundbath-lemonds-spa-wigwam-litchfield-park",
    title: "Resort Floating Sound Bath",
    venue: "LeMonds Spa — The Wigwam",
    blurb:
      "A floating sound bath at the historic Wigwam resort's LeMonds Spa in Litchfield Park.",
    image: "/venues/wigwam.jpg",
  },
  {
    itemId: 344396,
    slug: "superstition-shadows-floating-soundbath-apache-junction",
    title: "Floating Sound Bath",
    venue: "Superstition Shadows",
    blurb:
      "Float beneath the Superstition Mountains as the desert light fades — a sound bath in Apache Junction.",
    image: "/venues/superstition.jpg",
  },
  {
    itemId: 648798,
    slug: "mulberry-community-floating-soundbath-mesa",
    title: "Floating Sound Bath",
    venue: "Mulberry Community",
    blurb:
      "A community floating sound bath at Mulberry in Mesa — now open to the public.",
    image: "/venues/mulberry.jpg",
  },
  {
    itemId: 712901,
    slug: "floating-soundbath-grand-hyatt-scottsdale",
    title: "Resort Floating Sound Bath",
    venue: "Grand Hyatt Scottsdale",
    blurb:
      "A floating sound bath with live music at the Grand Hyatt Scottsdale — sink into the water and let the desert evening settle.",
  },
  {
    itemId: 698585,
    slug: "rooftop-floating-soundbath-skysill-westin-tempe",
    title: "Rooftop Floating Sound Bath",
    venue: "Skysill Rooftop Lounge — The Westin Tempe",
    blurb:
      "A rooftop floating sound bath at the Skysill Lounge atop The Westin Tempe — live music and city skyline above the water.",
  },
  {
    itemId: 708584,
    slug: "rooftop-floating-soundbath-omni-tempe",
    title: "Rooftop Floating Sound Bath",
    venue: "Omni Tempe Hotel",
    blurb:
      "A rooftop floating sound bath at the Omni Tempe Hotel — float beneath the open sky as live sound washes over you.",
  },
  {
    itemId: 171055,
    slug: "floating-soundbath-kino-aquatics-mesa",
    title: "Floating Sound Bath",
    venue: "Kino Aquatic Center",
    blurb:
      "A floating sound bath at the Kino Aquatic Center in Mesa — weightless on the water while live sound surrounds you.",
  },
  {
    itemId: 612512,
    slug: "floating-soundbath-revel-surf-park",
    title: "Floating Sound Bath",
    venue: "Revel Surf Park",
    blurb:
      "A floating sound bath on the still water at Revel Surf Park — a one-of-a-kind setting for live sound and deep rest.",
  },
  {
    itemId: 655636,
    slug: "indoor-floating-soundbath-swimhaus-gilbert",
    title: "Floating Sound Bath",
    venue: "SwimHaus Swim School",
    blurb:
      "An indoor floating sound bath at SwimHaus in Gilbert — climate-controlled calm on the water, any time of year.",
  },
  {
    itemId: 578505,
    slug: "indoor-floating-soundbath-kiwanis-tempe",
    title: "Indoor Floating Sound Bath",
    venue: "Kiwanis Recreation Center",
    city: "Tempe",
    blurb:
      "An indoor floating sound bath at the Kiwanis Recreation Center in Tempe — climate-controlled calm on the water, any time of year.",
    image: "https://cdn.filestackcontent.com/Xt429UiQLy2eDICcGtFn",
  },
  {
    itemId: 692276,
    slug: "floating-soundbath-pebblecreek-goodyear",
    title: "Community Floating Sound Bath",
    venue: "PebbleCreek",
    blurb:
      "A floating sound bath at PebbleCreek in Goodyear — float, breathe, and let live sound carry you.",
  },
  {
    itemId: 146434,
    slug: "lazy-river-water-aerobics-floating-yoga-mesa",
    title: "Lazy River Water Aerobics and Paddleboard Yoga/Pilates",
    venue: "Mesa Aquatics Complex",
    kind: "class",
    blurb:
      "A 90-minute high-energy aquatic workout — pool pilates, water aerobics, floating yoga and surf fitness at the Mesa Aquatics Complex.",
    image: "/water-aerobics-mesa.jpg",
  },
  {
    itemId: 642745,
    slug: "floating-soundbath-at-westin-kierland-resort-spa-scottsdale",
    title: "Resort Floating Sound Bath",
    venue: "Westin Kierland Resort & Spa",
    blurb:
      "Float weightlessly on the water as live sound washes over you at the Westin Kierland Resort & Spa pool in Scottsdale.",
  },
  {
    itemId: 722096,
    slug: "hotel-solaya-floating-soundbath-scottsdale",
    title: "Floating Sound Bath",
    venue: "Hotel Solaya",
    blurb:
      "A floating sound bath on the water at Hotel Solaya in Scottsdale — drift, breathe, and let the live sound carry you into deep rest.",
  },
  {
    itemId: 762421,
    slug: "hilton-phoenix-resort-at-the-peak-phoenix",
    title: "Resort Floating Sound Bath",
    venue: "Hilton Phoenix Resort at the Peak",
    blurb:
      "A resort floating sound bath at Hilton Phoenix Resort at the Peak — float on the water with live sound at the foot of Piestewa Peak.",
  },
  {
    // The Spa at the JW Marriott Scottsdale Camelback Inn Resort & Spa.
    itemId: 770167,
    slug: "floating-sound-bath-spa-camelback-inn-scottsdale",
    title: "Resort Floating Sound Bath",
    venue: "The Spa at Camelback Inn",
    city: "Scottsdale",
    blurb:
      "A resort floating sound bath at The Spa at JW Marriott Camelback Inn in Scottsdale — float on the water while live sound bath musicians play.",
  },
  {
    itemId: 762628,
    slug: "hilton-villas-scottsdale-floating-sound-bath-scottsdale",
    title: "Resort Floating Sound Bath",
    venue: "Hilton Scottsdale Resort & Villas",
    blurb:
      "A resort floating sound bath at Hilton Scottsdale Resort & Villas — drift on the water while live sound bath musicians play.",
  },
];

// ---------------------------------------------------------------------------
// Merge
// ---------------------------------------------------------------------------

/**
 * Per-person ticket price (USD) by FareHarbor item id — feeds `offers.price`
 * in the Event JSON-LD on /calendar and /locations/*.
 *
 * Lives here because FareHarbor's public API doesn't expose prices: every
 * rate field in the item, calendar and availability responses comes back
 * null. Dates, times and sold-out status still come live from the API at
 * build; only the price is hand-kept. A venue missing from this map still
 * gets its Event markup, just without a price — so when a price changes in
 * FareHarbor, change it here too.
 */
// Tiers per Sarah, Nov 2026: resorts $75 (Wigwam $80); rooftop pools, hotels
// and Revel Surf Park $50; city pools vary $35–50, so $40 unless the exact
// price is known (Kino and Skyline are $35). Community pools (Mulberry, PebbleCreek, Superstition
// Shadows) aren't priced yet.
const TICKET_PRICES_USD: Record<number, number> = {
  // Resorts
  714583: 75, // Arizona Grand Resort
  578969: 75, // JW Marriott Desert Ridge
  626146: 75, // Aji Spa at Sheraton Grand
  712901: 75, // Grand Hyatt Scottsdale
  642745: 75, // Westin Kierland
  762421: 75, // Hilton Phoenix Resort at the Peak
  770167: 75, // The Spa at Camelback Inn
  762628: 75, // Hilton Scottsdale Resort & Villas
  636156: 80, // LeMonds Spa at the Wigwam
  // Rooftop pools
  709135: 50, // Canopy by Hilton, Tempe
  698585: 50, // Skysill Rooftop, Westin Tempe
  708584: 50, // Omni Tempe
  // Hotels + Revel
  722096: 50, // Hotel Solaya
  725981: 50, // Hotel Adeline
  728366: 50, // DoubleTree by Hilton, Gilbert
  612512: 50, // Revel Surf Park
  // City pools
  171055: 35, // Kino Aquatics — "$35 includes Floating Board", FareHarbor description
  627535: 35, // Skyline Pool, Mesa — per Sarah, Nov 2026
  578505: 40, // Kiwanis Recreation Center, Tempe (midpoint)
  146434: 40, // Mesa Aquatics Complex lazy river class (midpoint)
};

function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Strip emoji/symbols and a trailing " - CITY" suffix from a raw item name. */
function cleanName(name: string): string {
  return name
    .replace(/[^\p{L}\p{N}\s&'/-]/gu, "") // drop emoji & decorative symbols
    .replace(/\s*-\s*[A-Z][A-Z\s]+$/u, "") // drop trailing "- MESA" style suffix
    .replace(/\s+/g, " ")
    .trim();
}

function toExperience(cat: CatalogItem, o?: Overlay): Experience {
  const venue = o?.venue ?? cat.venue;
  const city = o?.city ?? cat.city;
  // Full address for "Get directions" — only when FareHarbor gives us a street.
  // Some FareHarbor items pack the whole address into the street field
  // ("16150 W. Clubhouse Dr, Goodyear, AZ 85395") — keep just the street line.
  const street = (cat.street ?? "").split(",")[0].trim();
  const address = street
    ? [street, city, [cat.state, cat.postalCode].filter(Boolean).join(" ")]
        .filter(Boolean)
        .join(", ")
    : "";
  return {
    itemId: cat.itemId,
    slug: o?.slug ?? slugify(`${cleanName(cat.name)}-${city}`),
    title: o?.title ?? cleanName(cat.name),
    venue,
    city,
    state: cat.state || "AZ",
    lat: o?.lat ?? cat.lat ?? 0,
    lng: o?.lng ?? cat.lng ?? 0,
    address,
    street,
    postalCode: cat.postalCode ?? "",
    placeId: cat.googlePlaceId ?? "",
    kind: o?.kind ?? "soundbath",
    blurb:
      o?.blurb ??
      `A floating sound bath${venue ? ` at ${venue}` : ""}${city ? ` in ${city}` : ""}.`,
    image: o?.image || cat.image,
    featured: o?.featured,
    needsCuration: o ? undefined : true,
    price: TICKET_PRICES_USD[cat.itemId],
  };
}

function buildExperiences(): Experience[] {
  const overlayById = new Map(LOCATION_OVERLAYS.map((o) => [o.itemId, o]));
  const out: Experience[] = [];
  const used = new Set<number>();

  // 1. Curated venues, in overlay order — but only if still visible & valid.
  for (const o of LOCATION_OVERLAYS) {
    const cat = byId.get(o.itemId);
    if (!cat) {
      warn(`overlay item ${o.itemId} (${o.slug}) is not in the FareHarbor catalog — skipping`);
      continue;
    }
    if (!isLocationCatalogItem(cat)) {
      warn(`overlay item ${o.itemId} (${o.slug}) is now unlisted/retail in FareHarbor — hiding`);
      continue;
    }
    out.push(toExperience(cat, o));
    used.add(o.itemId);
  }

  // 2. AUTO-SURFACED: fixed-location venues with no overlay yet. They appear
  //    with a derived title/blurb so new venues are never invisible.
  for (const cat of catalog) {
    if (used.has(cat.itemId)) continue;
    if (overlayById.has(cat.itemId)) continue;
    if (!isLocationCatalogItem(cat)) continue;
    warn(
      `venue ${cat.itemId} ("${cat.name}") has no editorial overlay — auto-surfaced with derived copy. Add it to LOCATION_OVERLAYS in src/data/locations.ts.`,
    );
    out.push(toExperience(cat));
  }

  return out;
}

function warn(msg: string) {
  if (import.meta.env?.DEV) console.warn(`[locations] ${msg}`);
}

export const experiences: Experience[] = buildExperiences();

// ---------------------------------------------------------------------------
// Membership (its own page) + the private/bring-to-your-pool experience
// ---------------------------------------------------------------------------

/** The summer membership product (its own page, not a /locations entry). */
export const membership: Experience = {
  itemId: 633768,
  slug: "summer-fitness-paddleboard-yoga-membership",
  title: "Summer Fitness + Paddleboard Yoga Membership",
  venue: "",
  city: "Arizona",
  state: "AZ",
  lat: 33.4484,
  lng: -112.074,
  address: "",
  street: "",
  postalCode: "",
  placeId: "",
  kind: "membership",
  blurb:
    "Classes every Tuesday. $80 a month, no commitment — or $25 per class, so the membership saves you $20. Cancel anytime.",
  image:
    byId.get(633768)?.image || "/venues/membership-tuesdays.jpg",
  featured: true,
};

/**
 * The "Private Floating Sound Bath Experience" (bring-it-to-your-pool). Lives
 * on the /private-events page, not in /locations. Exposed for its Book button.
 */
export const PRIVATE_SOUNDBATH_ITEM_ID = 161553;

export function getExperienceBySlug(slug: string): Experience | undefined {
  if (slug === membership.slug) return membership;
  return experiences.find((e) => e.slug === slug);
}

// ---------------------------------------------------------------------------
// Native experiences — sold in-site (Square), not on FareHarbor
// ---------------------------------------------------------------------------

/**
 * A native booking product published to the website (listed_public = 1 with a
 * slug) from the staff tool. It gets its own Google-indexed /locations/<slug>
 * page that books directly on our site (/checkout) instead of the FareHarbor
 * lightframe. The data is snapshotted at build by scripts/generate-native-venues.mjs
 * (committed baseline is empty), so a venue published in the staff tool appears
 * after the next build. Kept SEPARATE from `experiences` (which is keyed on the
 * FareHarbor item id) so none of the FareHarbor-keyed code paths are affected.
 */
export interface NativeExperience {
  /** Native products id (prod_…) — the booking key, in place of a FareHarbor item id. */
  productId: string;
  slug: string;
  title: string;
  venue: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  address: string;
  blurb: string;
  image: string;
  kind: ExperienceKind;
  /** List price in cents (sessions may override). */
  priceCents: number;
  /** FareHarbor item id this product also mirrors, if any (usually null). */
  fareharborItemId: number | null;
  /** Upcoming open/sold-out dates baked at build, for the index + Event JSON-LD + static checkout links. */
  sessions: { sessionId: string; startAt: string; endAt: string | null; priceCents: number; soldOut: boolean }[];
}

interface NativeVenueJson {
  productId: string;
  slug: string;
  title: string;
  venueKey: string | null;
  kind: string;
  priceCents: number;
  summary: string | null;
  imageUrl: string | null;
  city: string | null;
  address: string | null;
  fareharborItemId: number | null;
  lat: number | null;
  lng: number | null;
  sessions?: { sessionId: string; startAt: string; endAt: string | null; priceCents: number; soldOut: boolean }[];
}

const NATIVE_FALLBACK_IMAGE = "/floating-boards-sunset.jpg";

const KNOWN_KINDS = new Set<ExperienceKind>(["soundbath", "class", "membership", "private"]);
function toKind(k: string): ExperienceKind {
  return KNOWN_KINDS.has(k as ExperienceKind) ? (k as ExperienceKind) : "soundbath";
}

function toNativeExperience(v: NativeVenueJson): NativeExperience {
  const venue = v.venueKey ?? "";
  const city = v.city ?? "";
  return {
    productId: v.productId,
    slug: v.slug,
    title: v.title,
    venue,
    city,
    state: "AZ",
    lat: typeof v.lat === "number" ? v.lat : 0,
    lng: typeof v.lng === "number" ? v.lng : 0,
    address: v.address ?? "",
    blurb:
      (v.summary && v.summary.trim()) ||
      `A floating sound bath${venue ? ` at ${venue}` : ""}${city ? ` in ${city}` : ""}.`,
    image: (v.imageUrl && v.imageUrl.trim()) || NATIVE_FALLBACK_IMAGE,
    kind: toKind(v.kind),
    priceCents: v.priceCents,
    fareharborItemId: v.fareharborItemId ?? null,
    sessions: v.sessions ?? [],
  };
}

export const nativeExperiences: NativeExperience[] = (
  (nativeJson.venues ?? []) as NativeVenueJson[]
).map(toNativeExperience);

export function getNativeExperienceBySlug(slug: string): NativeExperience | undefined {
  return nativeExperiences.find((e) => e.slug === slug);
}

/** Soonest future date for a native experience (ISO), if any — for the index card. */
export function nextNativeDate(e: NativeExperience): string | undefined {
  const now = Date.now();
  return [...e.sessions]
    .filter((s) => Date.parse(s.startAt) > now)
    .sort((a, b) => a.startAt.localeCompare(b.startAt))[0]?.startAt;
}
