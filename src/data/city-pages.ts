/**
 * City landing pages: /phoenix-sound-bath, /scottsdale-sound-bath and
 * /mesa-sound-bath (rendered by src/pages/CitySoundBath.tsx).
 *
 * The venue list on each page is built from the same data as /locations
 * (src/data/locations.ts + city-classes.json), so new venues and dates show
 * up on their own. Only the copy and FAQ live here.
 *
 * Copy rules: "sound bath" is two words; the boards are "floating water beds"
 * (jokingly) or paddleboards, never "floating boards"; sound reaches you
 * through the air, so no claims about feeling vibrations through the water;
 * benefits are about how people feel, not medical claims.
 *
 * Lines marked TODO(Sarah) are unconfirmed and need a review before launch.
 */
import type { FaqItem } from "./sound-bath-faq";

export interface CityPage {
  /** Route path, no leading slash. */
  path: string;
  /** Matches `city` on venues in locations.ts / city-classes.json. */
  city: string;
  title: string;
  description: string;
  /** Hero image (site-relative). */
  image: string;
  /** Intro paragraphs under the H1 (plain text). */
  intro: string[];
  /** Body sections, in order. */
  sections: { heading: string; paragraphs: string[] }[];
  faq: FaqItem[];
}

// Shared copy — the same facts as the main FAQ (src/data/sound-bath-faq.ts).
const WHAT_IT_IS =
  "A floating sound bath is a sound bath on the water. You lie back on an extra-wide paddleboard in a pool (we call it a floating water bed, and we're sticking with it) while live musicians play crystal singing bowls, gongs, chimes, flute and more. The session runs about 55 minutes: a guided meditation to help you settle in, then live sound, then a few gentle stretches to wake you back up. You don't paddle, you don't stand up, and nobody asks you to do anything except lie there.";

const NO_SWIMMING =
  "No experience is needed, whether that's meditation, yoga or paddleboarding. You lie down the whole time on a very stable board, and plenty of guests stay almost completely dry. Basic swimming ability is recommended but not required, life vests are available on request, and our instructors are trained in water safety and always nearby.";

const WHAT_TO_BRING =
  "Wear whatever you're comfortable lying down in: a swimsuit works, and so do quick-drying workout or yoga clothes. Bring a towel, a water bottle and a layer for evening sessions. We bring the floating water beds, a blanket and lavender eye mask for every guest, and all the instruments. Phones and jewelry are happiest left at home or in the car.";

const ARRIVAL =
  "Plan to arrive 10–15 minutes early to check in and get comfortable. Your confirmation email has the exact meeting spot for your venue, and if you have trouble finding us, call the number in that email.";

const FAQ_SWIM: FaqItem = {
  question: "Do I need to know how to swim?",
  answer: NO_SWIMMING,
};
const FAQ_BRING: FaqItem = {
  question: "What should I wear and bring?",
  answer: WHAT_TO_BRING,
};
const FAQ_LENGTH: FaqItem = {
  question: "How long is a floating sound bath?",
  answer:
    "About an hour. The session itself runs 55 minutes, and we ask you to arrive 10–15 minutes early to check in and settle onto your floating water bed.",
};
const FAQ_HOTEL_GUEST: FaqItem = {
  question: "Do I need to be a hotel guest to join a resort class?",
  answer:
    "No. Anyone can book a resort or hotel floating sound bath through our website, no room key required. Resort spa and pool amenities aren't included with your ticket, though some resorts offer sound bath guests special pricing.",
};

export const CITY_PAGES: CityPage[] = [
  {
    path: "phoenix-sound-bath",
    city: "Phoenix",
    title: "Floating Sound Bath in Phoenix | Desert Paddleboards",
    description:
      "Floating sound bath in Phoenix at JW Marriott Desert Ridge, Arizona Grand and Hilton at the Peak. Live sound on the water. See dates and book.",
    image: "/venues/jw-marriott.jpg",
    intro: [
      "Phoenix has no shortage of pools, and a few of its best resort pools spend the occasional evening as a floating sound bath. You lie back on the water as the sky goes orange, live musicians start to play, and the city's to-do list gets very quiet for an hour.",
    ],
    sections: [
      { heading: "What is a floating sound bath?", paragraphs: [WHAT_IT_IS] },
      {
        heading: "Where to float in Phoenix",
        paragraphs: [
          "Our most popular class is at the Revive Spa pool at JW Marriott Desert Ridge in north Phoenix, where award-winning Native American flutist Cody Blackbird joins a sound bath practitioner. It sells out often, so book ahead.",
          "Arizona Grand Resort sits at the edge of South Mountain, and Hilton Phoenix Resort at the Peak is tucked at the foot of Piestewa Peak, so both come with mountain views and no hiking. Every venue and its next dates are listed below.",
          "You don't need to be staying at the resort to join. These are public classes, open to locals and visitors alike, and they make an easy date night, a girls' night or a staycation evening that ends calmer than it started.",
        ],
      },
      { heading: "No swimming needed", paragraphs: [NO_SWIMMING] },
      { heading: "What to bring", paragraphs: [WHAT_TO_BRING] },
      {
        heading: "Arrival and parking",
        // TODO(Sarah): add parking for each Phoenix resort (self-park vs valet,
        // any fee or validation). The site doesn't say yet, so this stays general.
        paragraphs: [
          ARRIVAL,
          "Each resort handles its own parking, so leave a few extra minutes to park and walk to the pool.",
        ],
      },
    ],
    faq: [FAQ_SWIM, FAQ_BRING, FAQ_HOTEL_GUEST, FAQ_LENGTH],
  },
  {
    path: "scottsdale-sound-bath",
    city: "Scottsdale",
    title: "Floating Sound Bath in Scottsdale | Desert Paddleboards",
    description:
      "Floating sound bath in Scottsdale at Grand Hyatt, Hotel Adeline, Hotel Solaya, Camelback Inn and more. Live sound on the water. See dates and book.",
    image: "/venues/hotel-adeline.jpg",
    intro: [
      "Scottsdale does resort pools better than almost anywhere, and a handful of them now host a floating sound bath. Swap the pool-party playlist for live singing bowls, lie back on the water, and let the evening slow right down.",
    ],
    sections: [
      { heading: "What is a floating sound bath?", paragraphs: [WHAT_IT_IS] },
      {
        heading: "Where to float in Scottsdale",
        paragraphs: [
          "At Grand Hyatt Scottsdale you float in the adults-only pool while a live Native American flutist plays from the tiered waterfall. The Spa at JW Marriott Camelback Inn puts you in the heart of town with Camelback Mountain looking on, and Hilton Scottsdale Resort & Villas sits right on Scottsdale Road.",
          "Hotel Adeline and Hotel Solaya are both a short hop from Old Town, so it's easy to float first and head out for dinner or a cocktail after. Every venue and its next dates are listed below.",
          "You don't need a room key. Our resort and hotel classes are open to everyone, which makes them a favorite for girls' nights, couples and visitors who want one genuinely relaxing evening in the middle of a busy trip.",
        ],
      },
      { heading: "No swimming needed", paragraphs: [NO_SWIMMING] },
      { heading: "What to bring", paragraphs: [WHAT_TO_BRING] },
      {
        heading: "Arrival and parking",
        // TODO(Sarah): add parking for each Scottsdale hotel and resort (valet,
        // self-park, fees). The site doesn't say yet, so this stays general.
        paragraphs: [
          ARRIVAL,
          "Each hotel and resort handles its own parking, so leave a few extra minutes to park and find the pool.",
        ],
      },
    ],
    faq: [FAQ_SWIM, FAQ_BRING, FAQ_HOTEL_GUEST, FAQ_LENGTH],
  },
  {
    path: "mesa-sound-bath",
    city: "Mesa",
    title: "Floating Sound Bath in Mesa | Desert Paddleboards",
    description:
      "Floating sound bath in Mesa at Skyline Pool, Kino Aquatic Center, Revel Surf Park and Mulberry. Live sound on the water. See dates and book.",
    image: "/venues/skyline-pool.jpg",
    intro: [
      "Mesa is where the Floating Nap™ took off. City pools, a neighborhood pool and even a surf park lagoon all host floating sound baths here, so it's one of the easiest places in the Valley to try one for the first time.",
    ],
    sections: [
      { heading: "What is a floating sound bath?", paragraphs: [WHAT_IT_IS] },
      {
        heading: "Where to float in Mesa",
        paragraphs: [
          "Skyline Pool in east Mesa is where the Floating Nap™ went viral on TikTok, with the Superstition Mountains lighting up at sunset. Kino Aquatic Center is a recently renovated pool near downtown Mesa, tucked away from busy roads, so it gets surprisingly quiet once the music starts.",
          "A few select nights a year, the lagoon at Revel Surf Park swaps surf waves for sound waves, and beach access comes with your ticket. Mulberry, a neighborhood pool in southeast Mesa, is open to the public for its community sound baths. Every venue and its next dates are listed below.",
          "Mesa's city pools are our most affordable floating sound baths, which makes them a good first try, a fun night with friends or an easy thing to bring a skeptical partner to.",
        ],
      },
      { heading: "No swimming needed", paragraphs: [NO_SWIMMING] },
      { heading: "What to bring", paragraphs: [WHAT_TO_BRING] },
      {
        heading: "Arrival and parking",
        // TODO(Sarah): confirm parking at Skyline, Kino, Revel and Mulberry
        // (free lot? where to enter?). The site doesn't say yet.
        paragraphs: [ARRIVAL, "Leave a few extra minutes to park and walk to the pool."],
      },
    ],
    faq: [FAQ_SWIM, FAQ_BRING, FAQ_LENGTH],
  },
];

export function cityPageFor(city: string): CityPage | undefined {
  return CITY_PAGES.find((p) => p.city.toLowerCase() === city.toLowerCase());
}
