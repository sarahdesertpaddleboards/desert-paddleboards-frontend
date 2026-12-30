import { Link } from "react-router-dom";
import Seo from "@/components/Seo";
import JsonLd from "@/components/JsonLd";
import FareHarborButton from "@/components/FareHarborButton";
import { experiences, fromPriceLabel } from "@/data/locations";
import { cityClasses } from "@/data/city-classes";
import { CITY_PAGES } from "@/data/city-pages";
import { locationSeoFor, venueImageAlt } from "@/data/location-seo";
import { breadcrumbLd, faqPageLd, graph } from "@/lib/jsonld";
import { appendUtms } from "@/lib/utm";
import { fmtDateHeader, fmtTime, isUpcoming, useUpcomingSessions } from "@/lib/sessions";

const CITY_FALLBACK_IMAGE = "/floating-boards-sunset.jpg";

interface VenueRow {
  slug: string;
  heading: string;
  title: string;
  venue: string;
  image: string;
  price?: number;
  dates: string[];
  itemId?: number;
  bookingUrl?: string;
  bookingLabel?: string;
}

/**
 * /phoenix-sound-bath, /scottsdale-sound-bath, /mesa-sound-bath — one page per
 * city: copy + FAQ from src/data/city-pages.ts, and every floating sound bath
 * venue in that city with its upcoming dates (same data as /locations).
 */
export default function CitySoundBath({ path }: { path: string }) {
  const page = CITY_PAGES.find((p) => p.path === path)!;
  const sessions = useUpcomingSessions();

  const datesByItem = new Map<number, string[]>();
  for (const s of sessions) {
    const arr = datesByItem.get(s.itemId) ?? [];
    arr.push(s.startAt);
    datesByItem.set(s.itemId, arr);
  }

  const inCity = (city: string) => city.toLowerCase() === page.city.toLowerCase();
  const rows: VenueRow[] = [
    ...experiences
      .filter((e) => e.kind === "soundbath" && inCity(e.city))
      .map((e) => ({
        slug: e.slug,
        heading: locationSeoFor(e).h1,
        title: e.title,
        venue: e.venue,
        image: e.image,
        price: e.price,
        dates: [...(datesByItem.get(e.itemId) ?? [])].sort(),
        itemId: e.itemId,
      })),
    ...cityClasses
      .filter((c) => inCity(c.city) && /sound bath/i.test(c.title))
      .map((c) => ({
        slug: c.slug,
        heading: locationSeoFor({ ...c, blurb: c.note ?? "" }).h1,
        title: c.title,
        venue: c.venue,
        image: c.image || CITY_FALLBACK_IMAGE,
        price: c.isFree ? 0 : c.price,
        dates: c.sessions.map((s) => s.startAt).filter((iso) => isUpcoming(iso)).sort(),
        itemId: c.fareharborItemId,
        bookingUrl: c.bookingUrl,
        bookingLabel: c.bookingLabel,
      })),
  ];
  const scheduled = rows
    .filter((r) => r.dates.length > 0)
    .sort((a, b) => a.dates[0].localeCompare(b.dates[0]));
  const between = rows.filter((r) => r.dates.length === 0);

  const structuredData = graph([
    breadcrumbLd([
      { name: "Home", path: "/" },
      { name: "Floating Sound Bath Locations", path: "/locations" },
      { name: `Floating Sound Bath in ${page.city}`, path: `/${page.path}` },
    ]),
    faqPageLd(page.faq),
  ]);

  return (
    <main>
      <Seo title={page.title} description={page.description} image={page.image} />
      <JsonLd data={structuredData} />

      <div className="relative h-[42vh] min-h-[320px] w-full overflow-hidden bg-muted">
        <img
          src={page.image}
          alt={`Guests floating on the water during a floating sound bath in ${page.city}, Arizona`}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-black/35" />
        <div className="relative z-10 flex h-full items-end">
          <div className="container pb-8 text-white">
            <h1 className="max-w-3xl text-balance text-4xl font-bold leading-tight md:text-5xl">
              Floating Sound Bath in {page.city}
            </h1>
            <a
              href="#venues"
              className="mt-5 inline-flex cursor-pointer items-center justify-center rounded-full bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
            >
              See dates &amp; book
            </a>
          </div>
        </div>
      </div>

      <div className="container max-w-4xl space-y-12 py-12">
        <div className="space-y-4">
          {page.intro.map((p, i) => (
            <p key={i} className="text-lg leading-relaxed text-foreground">
              {p}
            </p>
          ))}
        </div>

        <section id="venues" className="scroll-mt-24 space-y-6">
          <h2 className="text-2xl font-bold">Upcoming floating sound baths in {page.city}</h2>
          {scheduled.length === 0 ? (
            <p className="text-muted-foreground">
              Nothing on the calendar in {page.city} right now. New dates are added often;{" "}
              <Link to="/calendar" className="font-semibold text-primary hover:underline">
                see every upcoming date
              </Link>
              .
            </p>
          ) : null}
          <ul className="space-y-6">
            {scheduled.map((r) => (
              <li
                key={r.slug}
                className="overflow-hidden rounded-2xl border border-border bg-card sm:grid sm:grid-cols-3"
              >
                <img
                  src={r.image}
                  alt={venueImageAlt(r.title, r.venue, page.city)}
                  loading="lazy"
                  className="aspect-[4/3] h-full w-full object-cover"
                />
                <div className="space-y-3 p-5 sm:col-span-2">
                  <h3 className="text-lg font-bold leading-snug">
                    <Link to={`/locations/${r.slug}`} className="hover:text-primary hover:underline">
                      {r.heading}
                    </Link>
                  </h3>
                  {typeof r.price === "number" ? (
                    <p className="text-sm font-semibold">{fromPriceLabel(r.price)}</p>
                  ) : null}
                  <ul className="space-y-1 text-sm text-muted-foreground">
                    {r.dates.slice(0, 3).map((iso) => (
                      <li key={iso}>
                        {fmtDateHeader(iso)} · {fmtTime(iso)}
                      </li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    {typeof r.itemId === "number" ? (
                      <FareHarborButton
                        itemId={r.itemId}
                        placement="city_page"
                        className="inline-flex cursor-pointer items-center justify-center rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                      >
                        Book
                      </FareHarborButton>
                    ) : r.bookingUrl ? (
                      <a
                        href={appendUtms(r.bookingUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                      >
                        {r.bookingLabel ?? "Register"} →
                      </a>
                    ) : null}
                    <Link
                      to={`/locations/${r.slug}`}
                      className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
                    >
                      Venue details
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {between.length > 0 ? (
            <p className="text-sm text-muted-foreground">
              Between dates in {page.city}:{" "}
              {between.map((r, i) => (
                <span key={r.slug}>
                  {i > 0 ? ", " : ""}
                  <Link to={`/locations/${r.slug}`} className="hover:text-primary hover:underline">
                    {r.venue || r.title}
                  </Link>
                </span>
              ))}
              . New dates are added often.
            </p>
          ) : null}
        </section>

        {page.sections.map((s) => (
          <section key={s.heading} className="space-y-3">
            <h2 className="text-2xl font-bold">{s.heading}</h2>
            {s.paragraphs.map((p, i) => (
              <p key={i} className="leading-relaxed text-muted-foreground">
                {p}
              </p>
            ))}
          </section>
        ))}

        <section className="space-y-4">
          <h2 className="text-2xl font-bold">Floating sound bath FAQ</h2>
          <dl className="space-y-5">
            {page.faq.map((f) => (
              <div key={f.question}>
                <dt className="font-semibold">{f.question}</dt>
                <dd className="mt-1 leading-relaxed text-muted-foreground">{f.answer}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm">
            <Link to="/faq" className="font-semibold text-primary hover:underline">
              More questions? Read the full FAQ
            </Link>
          </p>
        </section>

        <div className="rounded-2xl bg-brand-dark p-8 text-center text-white">
          <p className="text-2xl font-bold">Ready to float in {page.city}?</p>
          <a
            href="#venues"
            className="mt-4 inline-flex cursor-pointer items-center justify-center rounded-full bg-white px-8 py-3 text-sm font-semibold text-brand-dark hover:bg-white/90"
          >
            Pick a date &amp; book
          </a>
        </div>
      </div>
    </main>
  );
}
