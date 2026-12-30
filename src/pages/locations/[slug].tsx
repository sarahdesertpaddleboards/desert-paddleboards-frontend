import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { QRCodeSVG } from "qrcode.react";
import { MapPin, Navigation } from "lucide-react";
import { experiences, getExperienceBySlug, getNativeExperienceBySlug, fareHarborBookUrl, fromPriceLabel } from "@/data/locations";
import { cityClasses, getCityClassBySlug, nextCitySessionIso } from "@/data/city-classes";
import {
  directionsUrl,
  hasRoutableLocation,
  venueDestination,
  cityClassDestination,
} from "@/lib/directions";
import { locationContent } from "@/data/location-content";
import {
  locationSeoFor,
  nearbySoundBaths,
  seoTitle,
  venueImageAlt,
} from "@/data/location-seo";
import FareHarborButton from "@/components/FareHarborButton";
import VolunteerSignup from "@/components/VolunteerSignup";
import VisitInfo from "@/components/VisitInfo";
import Seo from "@/components/Seo";
import NotFound from "@/pages/NotFound";
import JsonLd from "@/components/JsonLd";
import { breadcrumbLd, datedClassEventsLd, fareHarborEventsLd, graph } from "@/lib/jsonld";
import { fmtDateHeader, fmtTime, isUpcoming, useUpcomingSessions } from "@/lib/sessions";
import { trackEvent } from "@/lib/analytics";
import { appendUtms, markdownUrlTransform } from "@/lib/utm";
import { SITE_URL } from "@/data/site";
import {
  getBookingAvailability,
  getNativeAvailabilityByItem,
  type BookingSession,
} from "@/lib/bookingApi";
import { useNativeMode } from "@/lib/nativeMode";
import { cityPageFor } from "@/data/city-pages";

/** $35.00 from cents, for the native-checkout (test) panel. */
function usd(cents: number): string {
  return `$${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;
}

const CITY_FALLBACK_IMAGE = "/floating-boards-sunset.jpg";

/**
 * A sound bath page whose own copy (intro + long description or blurb) is
 * under this many words also gets the shared What to expect / What to bring /
 * Arrival sections, so no location page is thin.
 */
const THIN_PAGE_WORDS = 300;

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Absolute URL for JSON-LD images — schema.org wants a full URL, not a path. */
function absoluteImage(src: string): string {
  return src.startsWith("http") ? src : `${SITE_URL}${src}`;
}

export default function LocationDetail() {
  const params = useParams();
  const slug = params.slug ?? "";
  const exp = getExperienceBySlug(slug);
  const city = exp ? undefined : getCityClassBySlug(slug);
  // A native experience: sold in-site (Square), its own indexed /locations page.
  const native = exp || city ? undefined : getNativeExperienceBySlug(slug);
  const upcomingSessions = useUpcomingSessions();

  // --- Native-checkout SANDBOX (test only; behind ?native) ----------------
  // When the page is opened with ?native, we ask the native booking engine
  // whether this experience (by its FareHarbor item id) has native sessions in
  // D1. If it does, the page offers direct in-site payment (/checkout?s=…)
  // instead of the FareHarbor lightframe — so we can test the whole native flow
  // against the real discovery page before switching anything over. Invisible
  // to real visitors (no ?native, no native sessions seeded). Client-only so
  // the SSG build never reads window.
  const nativeMode = useNativeMode();
  const [nativeSessions, setNativeSessions] = useState<BookingSession[]>([]);
  const itemIdForNative = exp ? exp.itemId : city?.fareharborItemId;
  useEffect(() => {
    // A published native experience ALWAYS books in-site (not a sandbox flag).
    if (native) {
      getBookingAvailability(native.productId)
        .then(setNativeSessions)
        .catch(() => setNativeSessions([]));
      return;
    }
    // FareHarbor venues / city classes only offer in-site checkout under ?native.
    if (!nativeMode || typeof itemIdForNative !== "number") {
      setNativeSessions([]);
      return;
    }
    getNativeAvailabilityByItem(itemIdForNative)
      .then(setNativeSessions)
      .catch(() => setNativeSessions([]));
  }, [native, nativeMode, itemIdForNative]);

  // Unknown slug — no pre-rendered page exists, so Cloudflare served 404.html
  // (with a 404 status). Render the same page so hydration matches it.
  if (!exp && !city && !native) return <NotFound />;

  // Normalised view model so one template renders both FareHarbor venues and
  // city-run classes.
  const view = exp
    ? {
        slug: exp.slug,
        title: exp.title,
        venue: exp.venue,
        city: exp.city,
        state: exp.state,
        image: exp.image,
        blurb: exp.blurb,
        isCity: false,
        address: exp.address || undefined,
        isFree: false,
        price: exp.price,
        bookingUrl: undefined as string | undefined,
        bookingLabel: undefined as string | undefined,
        note: undefined as string | undefined,
        sessions: [] as { startAt: string; endAt?: string; bookingUrl?: string }[],
      }
    : native
    ? {
        slug: native.slug,
        title: native.title,
        venue: native.venue,
        city: native.city,
        state: native.state,
        image: native.image,
        blurb: native.blurb,
        isCity: false,
        address: native.address || undefined,
        isFree: false,
        bookingUrl: undefined as string | undefined,
        bookingLabel: undefined as string | undefined,
        note: undefined as string | undefined,
        sessions: [] as { startAt: string; endAt?: string; bookingUrl?: string }[],
      }
    : {
        slug: city!.slug,
        title: city!.title,
        venue: city!.venue,
        city: city!.city,
        state: city!.state,
        image: city!.image || CITY_FALLBACK_IMAGE,
        blurb:
          city!.note ?? `A floating sound bath at ${city!.venue} in ${city!.city}.`,
        isCity: true,
        address: city!.address,
        isFree: Boolean(city!.isFree),
        price: city!.isFree ? 0 : city!.price,
        bookingUrl: city!.bookingUrl,
        bookingLabel: city!.bookingLabel,
        note: city!.note,
        sessions: city!.sessions.filter((s) => isUpcoming(s.startAt)),
      };

  // Booking flips to FareHarbor whenever an item id exists — a real FareHarbor
  // venue, OR a city class migrated into FareHarbor via `fareharborItemId`.
  const fhItemId = exp ? exp.itemId : native ? undefined : city!.fareharborItemId;

  // Queen Creek posts a separate listing per date, so the class-level link only
  // reaches the full city catalog and the visitor has to search for the right
  // class. Point the button at the soonest date that has its own listing, and
  // fall back to the class-level link for classes that don't post per-date ones.
  const nextCityBookingUrl = view.isCity
    ? [...view.sessions]
        .sort((a, b) => a.startAt.localeCompare(b.startAt))
        .find((s) => s.bookingUrl)?.bookingUrl
    : undefined;
  const cityBookingUrl = nextCityBookingUrl ?? view.bookingUrl;

  // Anything on the schedule? Static dates (city classes / featured events) or
  // live FareHarbor sessions. With nothing coming up, the booking card says so
  // instead of opening an empty FareHarbor calendar.
  const scheduled =
    view.sessions.length > 0 ||
    (typeof fhItemId === "number" &&
      upcomingSessions.some((s) => s.itemId === fhItemId));

  // A FareHarbor venue's own upcoming dates, so visitors see them on the page
  // instead of only after opening the booking lightframe.
  const fhDates = exp
    ? upcomingSessions
        .filter((s) => s.itemId === exp.itemId && isUpcoming(s.startAt))
        .sort((a, b) => a.startAt.localeCompare(b.startAt))
        .slice(0, 8)
    : [];

  // Native sandbox is "active" only when the flag is on AND we actually have
  // native dates to sell; otherwise the page behaves exactly as it does live.
  // Native dates to render. Prefer live availability once it loads; otherwise
  // fall back to the dates baked into this page at build, so the prerendered
  // HTML (what Google and the first paint see) is already bookable — no flash.
  const bakedNativeSlots = native
    ? native.sessions
        .filter((s) => Date.parse(s.startAt) > Date.now())
        .map((s) => ({ sessionId: s.sessionId, startAt: s.startAt, priceCents: s.priceCents, soldOut: s.soldOut }))
    : [];
  const liveNativeSlots = nativeSessions.map((s) => ({
    sessionId: s.sessionId,
    startAt: s.startAt,
    priceCents: s.priceCents,
    soldOut: s.soldOut || s.remaining <= 0,
  }));
  const nativeSlots = liveNativeSlots.length > 0 ? liveNativeSlots : bakedNativeSlots;

  const nativeActive = (native != null || nativeMode) && nativeSlots.length > 0;
  const soonestNativeId = nativeSlots[0]?.sessionId;
  const soonestNativePrice = nativeSlots[0]?.priceCents ?? 0;

  // "Getting there" — directions destination for this venue, if we can route.
  const dest = exp
    ? venueDestination(exp)
    : native
      ? {
          label: [native.venue, native.city, native.state].filter(Boolean).join(", "),
          address: native.address || undefined,
          lat: native.lat || undefined,
          lng: native.lng || undefined,
        }
      : city
        ? cityClassDestination(city)
        : null;
  const showDirections = dest ? hasRoutableLocation(dest) : false;

  const longDescription = locationContent[view.slug];
  const isSoundBath = exp ? exp.kind === "soundbath" : /sound bath/i.test(view.title);

  // Title / H1 / meta description / intro — curated per page in
  // src/data/location-seo.ts, with a unique templated fallback for new venues.
  const seo = locationSeoFor(view);
  // Slugs with upcoming dates (FareHarbor feed + city classes) — the nearby
  // links only point at venues someone can actually book.
  const scheduledItems = new Set(upcomingSessions.map((s) => s.itemId));
  const scheduledSlugs = new Set([
    ...experiences.filter((e) => scheduledItems.has(e.itemId)).map((e) => e.slug),
    ...cityClasses.filter((c) => nextCitySessionIso(c)).map((c) => c.slug),
  ]);
  const nearby = nearbySoundBaths(view.slug, scheduledSlugs);
  const isThin =
    isSoundBath && wordCount(`${seo.intro ?? ""} ${longDescription ?? view.blurb}`) < THIN_PAGE_WORDS;
  const cityPage = cityPageFor(view.city);

  // Structured data: one Event per upcoming date — from the build-time
  // FareHarbor feed for venues, or the static dates for city classes.
  const fhEvents = exp ? fareHarborEventsLd({ itemId: exp.itemId }) : [];
  const cityEvents = view.isCity
    ? datedClassEventsLd({
        ...view,
        description: view.blurb,
        offerUrl: view.bookingUrl ?? (fhItemId ? fareHarborBookUrl(fhItemId) : `${SITE_URL}/locations/${view.slug}`),
      })
    : [];

  // Native experiences: Event markup from the build-time snapshot of their
  // upcoming dates, so the indexed page ships real dates in its static HTML.
  const nativeEvents =
    native && native.sessions.length > 0
      ? native.sessions
          .filter((s) => Date.parse(s.startAt) > Date.now())
          .map((s) => ({
            "@context": "https://schema.org",
            "@type": "Event",
            name: `${view.title}${view.venue ? ` at ${view.venue}` : ""} — ${view.city}`,
            description: view.blurb,
            startDate: s.startAt,
            eventStatus: "https://schema.org/EventScheduled",
            eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
            ...(s.endAt ? { endDate: s.endAt } : {}),
            location: {
              "@type": "Place",
              name: view.venue,
              address: {
                "@type": "PostalAddress",
                ...(view.address ? { streetAddress: view.address } : {}),
                addressLocality: view.city,
                addressRegion: view.state,
                addressCountry: "US",
              },
            },
            image: [absoluteImage(view.image)],
            organizer: { "@id": `${SITE_URL}/#organization` },
            offers: {
              "@type": "Offer",
              url: `${SITE_URL}/locations/${view.slug}`,
              price: (s.priceCents / 100).toFixed(2),
              priceCurrency: "USD",
              availability: s.soldOut
                ? "https://schema.org/SoldOut"
                : "https://schema.org/InStock",
            },
          }))
      : [];

  const structuredData = graph([
    breadcrumbLd([
      { name: "Home", path: "/" },
      { name: "Floating Sound Bath Locations", path: "/locations" },
      { name: seo.h1, path: `/locations/${view.slug}` },
    ]),
    ...fhEvents,
    ...cityEvents,
    ...nativeEvents,
  ]);

  return (
    <main>
      <Seo
        title={seoTitle(seo.title)}
        description={seo.description}
        image={view.image}
        // The Santa Paddle event page is the main one; this venue page duplicates it.
        canonicalPath={city?.id === "santa-paddle" ? "/santa-paddle" : undefined}
      />
      <JsonLd data={structuredData} />

      {/* Hero */}
      <div className="relative h-[42vh] min-h-[320px] w-full overflow-hidden bg-muted">
        <img
          src={view.image}
          alt={venueImageAlt(view.title, view.venue, view.city)}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-black/35" />
        <div className="relative z-10 flex h-full items-end">
          <div className="container pb-8 text-white">
            {view.isCity ? (
              <p className="mb-2 inline-block rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wide backdrop-blur">
                {fhItemId ? "Featured event" : "City class · book with the city"}
              </p>
            ) : null}
            <h1 className="max-w-3xl text-balance text-4xl font-bold leading-tight md:text-5xl">
              {seo.h1}
            </h1>
            <p className="mt-2 text-lg font-medium text-white/95">
              {view.venue ? `${view.venue} · ` : ""}
              {view.city}
            </p>
            {typeof view.price === "number" ? (
              <p className="mt-1 text-lg font-semibold text-white">
                {fromPriceLabel(view.price)}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <div className="container grid grid-cols-1 gap-12 py-12 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Link to="/locations">
            <span className="inline-block cursor-pointer text-sm font-medium text-brand hover:text-brand-dark">
              &larr; All experiences
            </span>
          </Link>

          {seo.intro ? (
            <p className="text-lg leading-relaxed text-foreground">{seo.intro}</p>
          ) : null}

          {longDescription ? (
            <div className="prose prose-slate max-w-none prose-headings:font-bold prose-strong:text-foreground prose-li:marker:text-brand prose-p:text-muted-foreground prose-li:text-muted-foreground">
              <ReactMarkdown urlTransform={markdownUrlTransform(`/locations/${view.slug}`)}>{longDescription}</ReactMarkdown>
            </div>
          ) : (
            <p className="text-lg leading-relaxed text-muted-foreground">
              {view.blurb}
            </p>
          )}

          {/* Native-checkout sandbox banner (test only; behind ?native). Not
              shown for real published native experiences — those just book. */}
          {nativeMode && !native ? (
            <div className="rounded-2xl border-2 border-dashed border-primary/50 bg-primary/5 px-4 py-3 text-sm">
              <p className="font-semibold text-primary">Sandbox: native checkout (test)</p>
              <p className="mt-1 text-muted-foreground">
                {nativeActive
                  ? "The dates below take payment directly on our site — no redirect to FareHarbor. This is the future in-site booking flow."
                  : "No native dates are seeded for this experience yet, so it still books through FareHarbor."}
              </p>
            </div>
          ) : null}

          {/* Native dates — direct in-site checkout (sandbox). */}
          {nativeActive ? (
            <div className="space-y-3">
              <h2 className="text-xl font-bold">Upcoming dates</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
                {nativeSlots.map((s) => {
                  const soldOut = s.soldOut;
                  return (
                    <li
                      key={s.sessionId}
                      className="flex items-center justify-between gap-3 bg-card px-4 py-3"
                    >
                      <span className="text-sm font-medium">
                        {fmtDateHeader(s.startAt)}
                        <span className="ml-2 font-normal text-muted-foreground">
                          {fmtTime(s.startAt)}
                        </span>
                      </span>
                      <span className="flex items-center gap-3">
                        <span className="text-sm text-muted-foreground">{usd(s.priceCents)}</span>
                        {soldOut ? (
                          <span className="shrink-0 text-xs font-semibold text-muted-foreground">
                            Sold out
                          </span>
                        ) : (
                          <Link
                            to={`/checkout?s=${encodeURIComponent(s.sessionId)}`}
                            className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                          >
                            Buy ticket
                          </Link>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {isThin ? <VisitInfo venue={view.venue} /> : null}

          {/* Upcoming dates for FareHarbor venues — live feed (seeded from the
              build-time snapshot, so they're in the prerendered HTML too). */}
          {!nativeActive && fhDates.length > 0 ? (
            <div className="space-y-3">
              <h2 className="text-xl font-bold">Upcoming dates</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
                {fhDates.map((s) => (
                  <li
                    key={s.availabilityPk}
                    className="flex items-center justify-between gap-3 bg-card px-4 py-3"
                  >
                    <span className="text-sm font-medium">
                      {fmtDateHeader(s.startAt)}
                      <span className="ml-2 font-normal text-muted-foreground">
                        {fmtTime(s.startAt)}
                      </span>
                    </span>
                    {s.isSoldOut ? (
                      <a
                        href="sms:6024560884"
                        className="shrink-0 text-right text-xs font-semibold text-muted-foreground hover:text-primary"
                      >
                        Fully booked — text for waitlist
                      </a>
                    ) : s.isBookable === false ? (
                      // Only the live feed carries isBookable; the build-time
                      // snapshot omits it, so undefined means bookable.
                      <a
                        href="tel:6024560884"
                        className="shrink-0 text-right text-xs font-semibold text-muted-foreground hover:text-primary"
                      >
                        Booking closed — call to book
                      </a>
                    ) : (
                      <FareHarborButton
                        itemId={exp!.itemId}
                        className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                      >
                        Book
                      </FareHarborButton>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Upcoming dates — shown on-page for city classes (no lightframe). */}
          {view.isCity && view.sessions.length > 0 ? (
            <div className="space-y-3">
              <h2 className="text-xl font-bold">Upcoming dates</h2>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
                {view.sessions.slice(0, 8).map((s, i) => (
                  <li
                    key={i}
                    className="flex items-center justify-between gap-3 bg-card px-4 py-3"
                  >
                    <span className="text-sm font-medium">
                      {fmtDateHeader(s.startAt)}
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="text-sm text-muted-foreground">
                        {fmtTime(s.startAt)}
                      </span>
                      {s.bookingUrl ? (
                        <a
                          href={appendUtms(s.bookingUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() =>
                            trackEvent("city_register_click", {
                              city: view.city,
                              session: s.startAt.slice(0, 10),
                            })
                          }
                          className="shrink-0 text-sm font-semibold text-primary underline-offset-4 hover:underline"
                        >
                          Register →
                        </a>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Community volunteer sign-up — Witches Regatta only. Paddler
              registration goes through FareHarbor (the booking card). */}
          {city?.id === "witches-regatta" ? (
            <>
              <Link
                to="/witches-regatta"
                className="block rounded-2xl bg-brand-dark p-6 text-white hover:bg-brand-dark/90"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-white/80">Witches Regatta 2026</p>
                <p className="mt-1 text-xl italic">See the photos and drone video →</p>
              </Link>
              <VolunteerSignup />
            </>
          ) : null}

          {/* Santa Paddle: the full event page (FAQ, permit, rentals, RSVP) is /santa-paddle. */}
          {city?.id === "santa-paddle" ? (
            <Link
              to="/santa-paddle"
              className="block rounded-2xl bg-brand-dark p-6 text-white hover:bg-brand-dark/90"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.25em] text-white/80">Santa Paddle 2026</p>
              <p className="mt-1 text-xl italic">Full details, what to bring and free RSVP →</p>
            </Link>
          ) : null}

          {/* Internal links: the closest other floating sound baths + the FAQ. */}
          <nav aria-label="Nearby floating sound baths" className="space-y-3 border-t border-border pt-6">
            <h2 className="text-xl font-bold">More floating sound baths near {view.city}</h2>
            <ul className="space-y-2">
              {cityPage ? (
                <li>
                  <Link
                    to={`/${cityPage.path}`}
                    className="font-medium text-brand hover:text-brand-dark hover:underline"
                  >
                    Every floating sound bath in {cityPage.city}
                  </Link>
                </li>
              ) : null}
              {nearby.map((n) => (
                <li key={n.slug}>
                  <Link
                    to={`/locations/${n.slug}`}
                    className="font-medium text-brand hover:text-brand-dark hover:underline"
                  >
                    {n.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  to="/faq"
                  className="font-medium text-brand hover:text-brand-dark hover:underline"
                >
                  Floating sound bath FAQ: what to wear, bring and expect
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        {/* Booking card + "Getting there" */}
        <aside className="lg:col-span-1">
          <div className="sticky top-24 space-y-4">
          <div className="space-y-4 rounded-2xl border border-border bg-card p-6 shadow-sm">
            {!scheduled && !nativeActive ? (
              <>
                <h2 className="text-xl font-bold">Event not currently scheduled</h2>
                <p className="text-sm text-muted-foreground">
                  There are no dates on the calendar for this one right now. New
                  dates are added often — see what&apos;s coming up, or call or
                  text us.
                </p>
                <Link
                  to="/calendar"
                  className="inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                >
                  See upcoming events
                </Link>
                <a
                  href="tel:6024560884"
                  className="inline-flex w-full cursor-pointer items-center justify-center rounded-full border border-border px-8 py-3 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  Call or text 602.456.0884
                </a>
              </>
            ) : nativeActive ? (
              <>
                <h2 className="text-xl font-bold">Book this experience</h2>
                <p className="text-sm text-muted-foreground">
                  Pay directly on our site — no redirect. {usd(soonestNativePrice)} per person.
                </p>
                <Link
                  to={`/checkout?s=${encodeURIComponent(soonestNativeId!)}`}
                  className="inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                >
                  Buy ticket
                </Link>
              </>
            ) : fhItemId ? (
              <>
                <h2 className="text-xl font-bold">Book this experience</h2>
                {typeof view.price === "number" ? (
                  <p className="text-lg font-semibold">{fromPriceLabel(view.price)}</p>
                ) : null}
                <p className="text-sm text-muted-foreground">
                  Live dates, availability and pricing are shown when you book.
                </p>
                <FareHarborButton
                  itemId={fhItemId}
                  className="inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                >
                  Check dates &amp; book
                </FareHarborButton>
              </>
            ) : (
              <>
                <h2 className="text-xl font-bold">Register for this class</h2>
                {typeof view.price === "number" ? (
                  <p className="text-lg font-semibold">{fromPriceLabel(view.price)}</p>
                ) : null}
                <p className="text-sm text-muted-foreground">
                  This class is run with the city and booked through their
                  registration system. Tap below to reserve your spot.
                </p>
                <a
                  href={appendUtms(cityBookingUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackEvent("city_register_click", { city: view.city })
                  }
                  className="inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
                >
                  {view.bookingLabel ?? "Register"} →
                </a>
                {view.note ? (
                  <p className="text-xs text-muted-foreground">{view.note}</p>
                ) : null}
              </>
            )}
          </div>

          {/* Getting there — one-tap directions + a QR to send to your phone. */}
          {showDirections && dest ? (
            <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <MapPin className="h-5 w-5 text-brand" />
                <h2 className="text-lg font-bold">Getting there</h2>
              </div>
              <p className="mt-2 text-sm font-medium text-foreground">
                {view.venue}
              </p>
              <p className="text-sm text-muted-foreground">
                {dest.address ?? `${view.city}, ${view.state}`}
              </p>
              <a
                href={directionsUrl(dest)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  trackEvent("directions_click", { venue: dest.label })
                }
                className="mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-8 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
              >
                <Navigation className="h-4 w-4" />
                Get directions
              </a>
              {/* On a phone the button above already opens Maps, so the QR is
                  only useful on a larger screen — scan to open it on your phone. */}
              <div className="mt-5 hidden flex-col items-center border-t border-border pt-5 sm:flex">
                <QRCodeSVG value={directionsUrl(dest)} size={128} />
                <p className="mt-3 text-center text-xs text-muted-foreground">
                  Scan to open directions on your phone
                </p>
              </div>
            </div>
          ) : null}
          </div>
        </aside>
      </div>
    </main>
  );
}
