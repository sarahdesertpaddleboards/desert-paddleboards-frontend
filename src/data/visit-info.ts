/**
 * "What to expect / What to bring / Arrival" — the practical copy shared by
 * the city pages (src/data/city-pages.ts) and thin location pages
 * (src/components/VisitInfo.tsx). Every line restates something already in
 * the FAQ (src/data/sound-bath-faq.ts and src/pages/FAQ.tsx); change it there
 * too if it changes.
 */

export const WHAT_IT_IS =
  "A floating sound bath is a sound bath on the water. You lie back on an extra-wide paddleboard in a pool (we call it a floating water bed, and we're sticking with it) while live musicians play crystal singing bowls, gongs, chimes, flute and more. The session runs about 55 minutes: a guided meditation to help you settle in, then live sound, then a few gentle stretches to wake you back up. You don't paddle, you don't stand up, and nobody asks you to do anything except lie there.";

export const NO_SWIMMING =
  "No experience is needed, whether that's meditation, yoga or paddleboarding. You lie down the whole time on a very stable board, and plenty of guests stay almost completely dry. Basic swimming ability is recommended but not required, life vests are available on request, and our instructors are trained in water safety and always nearby.";

export const WHAT_TO_BRING =
  "Wear whatever you're comfortable lying down in: a swimsuit works, and so do quick-drying workout or yoga clothes. Bring a towel, a water bottle and a layer for evening sessions. We bring the floating water beds, a blanket and lavender eye mask for every guest, and all the instruments. Phones and jewelry are happiest left at home or in the car.";

export const ARRIVAL =
  "Plan to arrive 10–15 minutes early to check in and get comfortable. Your confirmation email has the exact meeting spot for your venue, and if you have trouble finding us, call the number in that email.";

/** The hour, in order (FAQ: "What happens during the session?"). */
export const TIMELINE: { when: string; what: string }[] = [
  { when: "10–15 minutes before", what: "Arrive, check in and find your floating water bed." },
  { when: "Start", what: "A short welcome and safety overview, then you settle onto your board with a blanket and lavender eye mask." },
  { when: "First", what: "A guided meditation and breathwork to help you slow down." },
  { when: "Most of the hour", what: "Live sound: crystal singing bowls, gongs, chimes, flute and more, while you float." },
  { when: "Last few minutes", what: "A few gentle floating stretches to wake you back up." },
  { when: "After", what: "Time to come back slowly, share if you'd like (it's optional), and say hello to your fellow floaters." },
];

// TODO(Sarah): parking isn't on the site yet for any venue. Once confirmed,
// add a per-venue parking line (e.g. a `parking` field on the venue overlay in
// src/data/locations.ts) and show it in VisitInfo's "Arrival" section.
export const MEETING_SPOT =
  "For resort and hotel classes we usually meet at the pool; at public pools, at the main entrance or a marked spot nearby.";
