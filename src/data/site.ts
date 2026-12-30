/** Canonical production site URL (no trailing slash). */
export const SITE_URL = "https://desertpaddleboards.com";

/**
 * Name, phone + social — the business identity used across JSON-LD.
 * Desert Paddleboards is MOBILE: the business node gets `areaServed` only and
 * never a street address (the office address stays private). Venue addresses
 * belong on each Event's `location`, not here.
 */
export const business = {
  name: "Desert Paddleboards",
  url: SITE_URL,
  telephone: "+1-602-456-0884",
  email: "sarah@desertpaddleboards.com",
  description:
    "Arizona's original floating sound bath. Float on a paddleboard while live sound bath musicians play at resort, rooftop and city pools across Phoenix, Scottsdale, Mesa, Tempe, Chandler and Gilbert.",
  logo: `${SITE_URL}/logo.png`,
  // Same profiles the footer links to.
  sameAs: [
    "https://facebook.com/desertpaddleboards",
    "https://instagram.com/desertpaddleboards",
    "https://tiktok.com/@desertpaddleboards",
  ],
  /** The business node's areaServed: the core metro cities. */
  coreCities: ["Phoenix", "Scottsdale", "Mesa", "Tempe", "Chandler"],
  /** Every city we run in, for the Service nodes on the service pages. */
  areaServed: [
    "Phoenix",
    "Scottsdale",
    "Mesa",
    "Tempe",
    "Chandler",
    "Gilbert",
    "Queen Creek",
    "Apache Junction",
    "Goodyear",
    "Litchfield Park",
    "Avondale",
    "Sedona",
  ],
  priceRange: "$$",
};
