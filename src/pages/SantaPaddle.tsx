import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Calendar, Camera, Clock, Dog, MapPin, Shirt, Sticker, Users } from "lucide-react";
import Seo from "@/components/Seo";
import JsonLd from "@/components/JsonLd";
import FareHarborButton, { useFareHarborEmbed } from "@/components/FareHarborButton";
import { breadcrumbLd, graph } from "@/lib/jsonld";
import { isUpcoming } from "@/lib/phoenix-date";
import { SITE_URL } from "@/data/site";
import { fareHarborBookUrl } from "@/data/locations";

/**
 * /santa-paddle — our free December community paddle on Tempe Town Lake.
 * This is the MAIN Santa Paddle page (the /locations/santa-paddle-tempe-town-lake
 * venue page points its canonical here). RSVP goes through FareHarbor
 * (item 146502, free) so we can send updates. The same date is a featured
 * event in city-classes.json, so it also shows on the homepage and
 * /community-events. Facts confirmed by Sarah, Dec 3 2026: arrive 9:30,
 * launch 10, back ~noon; ~50 people; running since 2021; $40 board rental;
 * City permit via QR code at the lake; dog life jackets recommended.
 */

const SANTA_ITEM_ID = 146502;
const EVENT = {
  dateLabel: "Saturday, December 12",
  timeLabel: "Arrive 9:30 AM · launch 10:00 AM",
  doorIso: "2026-12-12T09:30:00-07:00",
  startIso: "2026-12-12T10:00:00-07:00",
  endIso: "2026-12-12T12:00:00-07:00",
};

/**
 * Sarah's 12 News (KPNX) segment about Santa Paddle. Before it airs the page
 * says "Catch Sarah on 12 News…"; after, "As seen on 12 News". The prerendered
 * HTML uses the build-time wording and the browser re-checks the clock.
 * Add the clip URL to TV.clipUrl once 12 News posts it.
 */
const TV = {
  airsIso: "2026-12-11T13:00:00-07:00",
  clipUrl: "" as string,
};

function useHasAired(iso: string) {
  // Start false so the first browser render matches the prerendered HTML
  // (no hydration mismatch), then switch once mounted.
  const [aired, setAired] = useState(false);
  useEffect(() => {
    setAired(Date.now() >= Date.parse(iso));
  }, [iso]);
  return aired;
}

const PERMIT_URL =
  "https://anc.apm.activecommunities.com/tempeopportunities/membership/search/detail/242?onlineSiteId=0&locale=en-US";

const hero = {
  src: "/santa-paddle/santas-under-bridge.jpg",
  alt: "Paddlers dressed as Santa on paddleboards under the Mill Avenue bridge during the free Santa Paddle on Tempe Town Lake in Tempe, Arizona",
};

const photos = [
  { src: "/santa-paddle/sarah-and-dog-santa.webp", alt: "Sarah in a Santa dress on her paddleboard with her golden retriever in a Santa suit" },
  { src: "/santa-paddle/santas-under-mill-ave-bridge.webp", alt: "Santas on decorated paddleboards gathering under the Mill Avenue bridge" },
  { src: "/santa-paddle/dog-in-tinsel.webp", alt: "A golden retriever in tinsel and a Santa vest riding a paddleboard" },
  { src: "/santa-paddle/mrs-claus-paddling.webp", alt: "A Mrs. Claus paddling a garland-covered board across Tempe Town Lake" },
  { src: "/santa-paddle/santas-and-dog-skyline.webp", alt: "Santas standing on paddleboards with a dog in front of the Tempe skyline" },
  { src: "/santa-paddle/under-the-bridge-with-dog.webp", alt: "A dog in a Happy Holidays sweater watching Santas paddle under the bridge" },
  { src: "/santa-paddle/kayak-with-dog.jpg", alt: "A paddler in a Santa hat in a red kayak with a dog in an elf sweater" },
  { src: "/santa-paddle/santa-and-dog.jpg", alt: "A Santa, Mrs. Claus and a golden retriever in a Santa suit by Tempe Town Lake" },
];

const expect = [
  { icon: Users, text: "An easy group paddle around Tempe Town Lake. Not a race. All ages welcome." },
  { icon: Shirt, text: "Holiday costumes encouraged. The sillier the better." },
  { icon: Dog, text: "Dogs welcome on a leash (and in antlers, ideally)." },
  { icon: Camera, text: "Photo ops under the Mill Avenue bridge." },
  { icon: Sticker, text: "Santa Paddle stickers for sale on the day." },
];

/** Plain-text Q&A: rendered on the page and mirrored in FAQPage structured data. */
const faqs: { q: string; a: string }[] = [
  {
    q: "Is the Santa Paddle free?",
    a: "Yes. There's no charge to join. The only cost is the City of Tempe's $10 day permit for your board or kayak, which you can buy by scanning the QR code at the lake.",
  },
  {
    q: "Can I rent a paddleboard?",
    a: "Yes. Rent a board from us for $40. Text 602.456.0884 to reserve one.",
  },
  {
    q: "Do I need to RSVP?",
    a: "It's not required, but please do. It's free, it takes a minute, and it's how we tell you if the weather changes anything.",
  },
  {
    q: "Can I bring my dog?",
    a: "Yes. Dogs on a leash are welcome on the paddle and on the shore. A dog life jacket is recommended. Antlers are strongly encouraged.",
  },
  {
    q: "I've never paddleboarded. Can I still come?",
    a: "Yes. You can kneel or sit the whole time, and it's a slow group paddle. Nobody will notice, and sitting makes the better photo.",
  },
  {
    q: "Where do I park?",
    a: "At Tempe Town Lake Marina, 550 E. Tempe Town Lake, on the north side of the lake. Come at 9:30 so you have time to park, buy your permit and get your board ready.",
  },
  {
    q: "Can I just come and watch?",
    a: "Yes. Come to the hill by Tempe Town Lake Marina for the 10 AM launch and wave at the Santas.",
  },
  {
    q: "What if the weather's bad?",
    a: "If anything changes, we'll text everyone who RSVPed.",
  },
  {
    q: "Can I swim?",
    a: "No. Swimming isn't allowed in Tempe Town Lake, so plan to stay on your board. Paddle counter-clockwise and keep it wakeless.",
  },
  {
    q: "Is Santa Paddle the same as the Witches Regatta?",
    a: "Same lake, same idea, different costumes, and a smaller, cozier crowd. The Witches Regatta is our Halloween paddle in October; Santa Paddle is the December one.",
  },
];

export default function SantaPaddle() {
  useFareHarborEmbed();
  const tvAired = useHasAired(TV.airsIso);

  const structuredData = graph([
    breadcrumbLd([
      { name: "Home", path: "/" },
      { name: "Community Events", path: "/community-events" },
      { name: "Santa Paddle", path: "/santa-paddle" },
    ]),
    // Event markup only while the date is still ahead (Arizona time).
    ...(isUpcoming(EVENT.startIso) ? [{
      "@type": "Event",
      name: "Santa Paddle on Tempe Town Lake",
      description:
        "A free Christmas paddle on Tempe Town Lake, every December since 2021. Santas, elves and dogs in antlers on paddleboards and kayaks. Bring your own board or rent one for $40.",
      doorTime: EVENT.doorIso,
      startDate: EVENT.startIso,
      endDate: EVENT.endIso,
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      isAccessibleForFree: true,
      image: [`${SITE_URL}${hero.src}`],
      location: {
        "@type": "Place",
        name: "Tempe Town Lake Marina",
        address: {
          "@type": "PostalAddress",
          streetAddress: "550 E. Tempe Town Lake",
          addressLocality: "Tempe",
          addressRegion: "AZ",
          postalCode: "85281",
          addressCountry: "US",
        },
      },
      url: `${SITE_URL}/santa-paddle`,
      organizer: { "@id": `${SITE_URL}/#organization` },
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
        // Untagged: clicks on this URL come from Google, not our pages.
        url: fareHarborBookUrl(SANTA_ITEM_ID),
        availability: "https://schema.org/InStock",
      },
    }] : []),
    {
      "@type": "FAQPage",
      mainEntity: faqs.map(({ q, a }) => ({
        "@type": "Question",
        name: q,
        acceptedAnswer: { "@type": "Answer", text: a },
      })),
    },
  ]);

  const rsvpClass =
    "inline-flex cursor-pointer items-center justify-center rounded-full bg-primary px-7 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90";
  const textLink = "font-semibold text-brand-dark underline underline-offset-2";

  return (
    <main>
      <Seo
        title="Santa Paddle 2026 | Free Christmas Paddle, Tempe Town Lake"
        description="Santas, elves and dogs in antlers on paddleboards and kayaks. Free holiday paddle on Tempe Town Lake, Sat Dec 12. Arrive 9:30, launch 10 am. RSVP free."
        image={hero.src}
      />
      <JsonLd data={structuredData} />

      {/* Hero */}
      <div className="relative h-[52vh] min-h-[380px] w-full overflow-hidden bg-muted">
        <img src={hero.src} alt={hero.alt} className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-dark/85 via-brand-dark/40 to-transparent" />
        <div className="relative z-10 flex h-full items-end">
          <div className="container pb-10 text-white">
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-white/90">
              Free · {EVENT.dateLabel} · Tempe Town Lake
            </p>
            <h1 className="mt-2 max-w-3xl text-balance text-4xl italic leading-tight md:text-6xl">
              The Santa Paddle
            </h1>
            <p className="mt-3 max-w-2xl text-base text-white/90 md:text-lg">
              A free Christmas paddle on Tempe Town Lake. Dress up, hop on your board and fly
              across the lake like Santa's sleigh.
            </p>
            <p className="mt-3 inline-block rounded-full bg-white/15 px-4 py-1.5 text-sm font-semibold text-white">
              {tvAired ? (
                TV.clipUrl ? (
                  <a href={TV.clipUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                    As seen on 12 News: watch the segment
                  </a>
                ) : (
                  "As seen on 12 News"
                )
              ) : (
                "Catch Sarah on 12 News, Friday Dec 11 at 1 PM"
              )}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <FareHarborButton itemId={SANTA_ITEM_ID} className={rsvpClass}>
                RSVP free
              </FareHarborButton>
              <a
                href="https://www.google.com/maps/search/?api=1&query=Tempe+Town+Lake+Marina+550+E+Tempe+Town+Lake+Tempe+AZ+85281"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-full border border-white/80 px-7 py-3 text-sm font-semibold text-white hover:bg-white/10"
              >
                <MapPin className="mr-2 h-4 w-4" aria-hidden="true" />
                Get directions
              </a>
            </div>
          </div>
        </div>
      </div>

      <div className="container space-y-16 py-14">
        {/* Key facts */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-border bg-card p-6">
            <Calendar className="h-6 w-6 text-brand" aria-hidden="true" />
            <h2 className="mt-3 text-sm font-semibold uppercase tracking-[0.15em] text-muted-foreground">When</h2>
            <p className="mt-1 text-lg font-semibold">{EVENT.dateLabel}</p>
            <p className="text-muted-foreground">{EVENT.timeLabel}</p>
            <p className="text-muted-foreground">Back by about noon</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-6">
            <MapPin className="h-6 w-6 text-brand" aria-hidden="true" />
            <h2 className="mt-3 text-sm font-semibold uppercase tracking-[0.15em] text-muted-foreground">Where</h2>
            <p className="mt-1 text-lg font-semibold">Tempe Town Lake Marina</p>
            <p className="text-muted-foreground">North side · 550 E. Tempe Town Lake, Tempe, AZ 85281</p>
            <p className="text-muted-foreground">Park at the marina</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-6">
            <Clock className="h-6 w-6 text-brand" aria-hidden="true" />
            <h2 className="mt-3 text-sm font-semibold uppercase tracking-[0.15em] text-muted-foreground">Cost</h2>
            <p className="mt-1 text-lg font-semibold">Free</p>
            <p className="text-muted-foreground">Just the City's $10 lake permit. No board? Rent one for $40.</p>
          </div>
        </section>

        {/* About */}
        <section className="grid gap-10 md:grid-cols-2 md:items-start">
          <div className="space-y-4">
            <h2 className="text-3xl italic">What it is</h2>
            <p className="text-muted-foreground">
              Every December since 2021, a small fleet of Santas, elves, reindeer and Mrs. Clauses
              takes over Tempe Town Lake on paddleboards and kayaks. We paddle together under the
              Mill Avenue bridge, wave at the people on the shore, take far too many photos, and
              paddle back. It's not a race and nobody wins. Some years it feels like there are
              more dogs in antlers than people in beards.
            </p>
            <p className="text-muted-foreground">
              It's about 50 people, small enough that you'll know half of them by the end of the
              morning, and one of the few free things to do in Tempe at Christmas that gets you out
              on the water in December.
            </p>
            <ul className="space-y-3 pt-2">
              {expect.map(({ icon: Icon, text }) => (
                <li key={text} className="flex gap-3">
                  <Icon className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-4 rounded-2xl bg-brand/10 p-6 md:p-8">
            <h2 className="text-2xl italic">What to bring</h2>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                A paddleboard, kayak or canoe, and a paddle. No board? Rent one from us for $40: text{" "}
                <a href="sms:6024560884" className={textLink}>
                  602.456.0884
                </a>
                .
              </li>
              <li>
                A Coast Guard-approved life jacket. Required on the lake for every paddler; anyone 12
                or under wears theirs the whole time.
              </li>
              <li>
                A Tempe Town Lake permit. The City requires one for every board, kayak and canoe on
                the lake, rentals included: $10 for a day pass. Scan the QR code at the lake, or{" "}
                <a href={PERMIT_URL} target="_blank" rel="noopener noreferrer" className={textLink}>
                  buy it online from the City of Tempe
                </a>
                .
              </li>
              <li>A holiday costume, for you and the dog.</li>
              <li>A dog life jacket if your dog is riding on the board (recommended).</li>
              <li>Water, sunscreen and shoes you don't mind getting wet.</li>
            </ul>
            <p className="text-sm text-muted-foreground">
              Arrive at 9:30 so you're on the water at 10. We meet on the hill by Tempe Town Lake
              Marina on the north side of the lake.
            </p>
          </div>
        </section>

        {/* FAQ */}
        <section className="space-y-6">
          <h2 className="text-3xl italic">Questions people ask</h2>
          <dl className="grid gap-4 md:grid-cols-2">
            {faqs.map(({ q, a }) => (
              <div key={q} className="rounded-2xl border border-border bg-card p-6">
                <dt className="font-semibold">{q}</dt>
                <dd className="mt-2 text-muted-foreground">{a}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-muted-foreground">
            More on the day itself in our{" "}
            <Link to="/blog/santa-paddle" className={textLink}>
              Santa Paddle guide
            </Link>
            .
          </p>
        </section>

        {/* Gallery */}
        <section className="space-y-6">
          <h2 className="text-3xl italic">Santa Paddles past</h2>
          <p className="text-muted-foreground">Santa Paddle on Tempe Town Lake, every December since 2021.</p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {photos.map((p) => (
              <img
                key={p.src}
                src={p.src}
                alt={p.alt}
                loading="lazy"
                className="aspect-[4/5] w-full rounded-xl object-cover"
              />
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="rounded-3xl bg-brand-dark p-8 text-center text-white md:p-12">
          <h2 className="text-3xl italic md:text-4xl">See you on the lake, Santa</h2>
          <p className="mx-auto mt-3 max-w-xl text-white/85">
            It's free. RSVP so we know you're coming and can send you any weather updates.
            Questions: sarah@desertpaddleboards.com or 602.456.0884.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <FareHarborButton
              itemId={SANTA_ITEM_ID}
              className="inline-flex cursor-pointer items-center justify-center rounded-full bg-white px-7 py-3 text-sm font-semibold text-brand-dark hover:bg-white/90"
            >
              RSVP free
            </FareHarborButton>
            <Link
              to="/community-events"
              className="inline-flex items-center justify-center rounded-full border border-white/80 px-7 py-3 text-sm font-semibold text-white hover:bg-white/10"
            >
              More community events
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
