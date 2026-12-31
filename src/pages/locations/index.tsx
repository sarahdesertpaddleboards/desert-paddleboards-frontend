import { useMemo } from "react";
import { Link } from "react-router-dom";
import { experiences, fromPriceLabel, nativeExperiences, nextNativeDate } from "@/data/locations";
import { cityClasses } from "@/data/city-classes";
import { useMergedSessions, isUpcoming, TZ } from "@/lib/sessions";
import buildTimeUpcoming from "@/data/upcoming.generated.json";
import Seo from "@/components/Seo";
import JsonLd from "@/components/JsonLd";
import GoogleReviews from "@/components/GoogleReviews";
import { breadcrumbLd } from "@/lib/jsonld";
import { locationSeoFor, venueImageAlt } from "@/data/location-seo";

const CITY_FALLBACK_IMAGE = "/floating-boards-sunset.jpg";

/** Compact "Fri, Aug 7" for the next-session line. */
function fmtNext(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    timeZone: TZ,
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

interface VenueCard {
  key: string;
  slug: string;
  title: string;
  /** Unique per-venue heading (the location page's H1). */
  heading: string;
  venue: string;
  city: string;
  image: string;
  /** Soonest upcoming session (ISO), if known. */
  next?: string;
  /** Per-person price in USD, if known (0 = free). */
  price?: number;
}

export default function LocationsIndex() {
  // Feed (FareHarbor) + static city classes, merged + sorted. City-class dates
  // are known immediately; FareHarbor dates arrive when the live feed loads.
  const sessions = useMergedSessions();

  // Earliest upcoming session per FareHarbor item id and per detail-page slug.
  //
  // Seeded from the build-time snapshot so the PRERENDERED html already knows
  // which venues have dates. useMergedSessions() only fills in on the client,
  // so without this seed the static page Google crawls would show no FareHarbor
  // venues at all once we filter dateless ones out.
  const { nextByItem, nextBySlug } = useMemo(() => {
    const byItem = new Map<number, string>();
    const bySlug = new Map<string, string>();
    const now = Date.now();
    for (const s of (buildTimeUpcoming.sessions ?? []) as { itemId: number; startAt: string }[]) {
      if (!isUpcoming(s.startAt, now)) continue;
      const cur = byItem.get(s.itemId);
      if (!cur || s.startAt < cur) byItem.set(s.itemId, s.startAt);
    }
    for (const s of sessions) {
      if (typeof s.itemId === "number") {
        const cur = byItem.get(s.itemId);
        if (!cur || s.startAt < cur) byItem.set(s.itemId, s.startAt);
      }
      if (s.slug) {
        const cur = bySlug.get(s.slug);
        if (!cur || s.startAt < cur) bySlug.set(s.slug, s.startAt);
      }
    }
    return { nextByItem: byItem, nextBySlug: bySlug };
  }, [sessions]);

  const venues = useMemo<VenueCard[]>(() => {
    const fromFareHarbor: VenueCard[] = experiences.map((e) => ({
      key: e.slug,
      slug: e.slug,
      title: e.title,
      heading: locationSeoFor(e).h1,
      venue: e.venue,
      city: e.city,
      image: e.image,
      next: nextByItem.get(e.itemId),
      price: e.price,
    }));

    // City-run sound baths (Avondale, Queen Creek, Sedona). Featured events that
    // book through FareHarbor (Witches Regatta, Salt River) have a
    // fareharborItemId and live under Events/Adventures — not this sound bath grid.
    const fromCity: VenueCard[] = cityClasses
      .filter((c) => typeof c.fareharborItemId !== "number")
      .map((c) => ({
        key: c.id,
        slug: c.slug,
        title: c.title,
        heading: locationSeoFor({ ...c, blurb: c.note ?? "" }).h1,
        venue: c.venue,
        city: c.city,
        image: c.image || CITY_FALLBACK_IMAGE,
        next: nextBySlug.get(c.slug),
        price: c.isFree ? 0 : c.price,
      }));

    // Native experiences (sold in-site) with their own published page.
    const fromNative: VenueCard[] = nativeExperiences.map((e) => ({
      key: e.slug,
      slug: e.slug,
      title: e.title,
      heading: locationSeoFor(e).h1,
      venue: e.venue,
      city: e.city,
      image: e.image,
      next: nextNativeDate(e),
    }));

    // Only surface venues that are actually bookable — a card with no date is a
    // dead end for someone trying to book. Dateless venues drop to the quiet
    // list below the grid so their pages keep an internal link (and their SEO).
    return [...fromFareHarbor, ...fromCity, ...fromNative]
      .filter((v) => Boolean(v.next))
      .sort((a, b) => {
        const an = a.next ?? "9999";
        const bn = b.next ?? "9999";
        if (an !== bn) return an.localeCompare(bn);
        return a.title.localeCompare(b.title);
      });
  }, [nextByItem, nextBySlug]);

  /** Venues with nothing on the books yet — listed, but out of the booking path. */
  const between = useMemo(() => {
    const shown = new Set(venues.map((v) => v.slug));
    const fh = experiences
      .filter((e) => !shown.has(e.slug))
      .map((e) => ({ slug: e.slug, label: `${e.venue || e.title} · ${e.city}` }));
    const city = cityClasses
      .filter((c) => typeof c.fareharborItemId !== "number" && !shown.has(c.slug))
      .map((c) => ({ slug: c.slug, label: `${c.venue} · ${c.city}` }));
    const native = nativeExperiences
      .filter((e) => !shown.has(e.slug))
      .map((e) => ({ slug: e.slug, label: `${e.venue || e.title} · ${e.city}` }));
    return [...fh, ...city, ...native].sort((a, b) => a.label.localeCompare(b.label));
  }, [venues]);

  return (
    <main className="container py-16">
      <Seo
        title="Floating Sound Baths in Phoenix, Scottsdale, Mesa & Tempe | Desert Paddleboards"
        description="Every floating sound bath location in Arizona: resort, rooftop and city pools in Phoenix, Scottsdale, Mesa, Tempe, Chandler, Gilbert and Sedona."
      />
      <JsonLd
        data={breadcrumbLd([
          { name: "Home", path: "/" },
          { name: "Floating Sound Bath Locations", path: "/locations" },
        ])}
      />

      <header className="max-w-2xl space-y-4">
        <p className="text-sm font-semibold uppercase tracking-[0.25em] text-brand">
          Experiences
        </p>
        <h1 className="text-balance text-4xl font-bold leading-tight">
          Floating Sound Baths Across Arizona
        </h1>
        <p className="text-lg text-muted-foreground">
          Resort pools, rooftop pools, city pools and one very relaxed lazy river:
          pick your floating sound bath and let live sound healing do the rest.
          Sorted by what&apos;s coming up next. Choose a location to see dates and
          book, and check back for new dates.
        </p>
      </header>

      <section className="mt-12 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
        {venues.map((v) => (
          <Link key={v.key} to={`/locations/${v.slug}`}>
            <article className="group flex h-full cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-card transition-shadow hover:shadow-lg">
              <div className="aspect-[4/3] overflow-hidden bg-muted">
                <img
                  src={v.image}
                  alt={venueImageAlt(v.title, v.venue, v.city)}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </div>
              <div className="flex flex-1 flex-col space-y-1 p-5">
                <h2 className="text-lg font-bold leading-snug">{v.heading}</h2>
                <p className="text-sm font-medium text-muted-foreground">
                  {v.venue ? `${v.venue} · ` : ""}
                  {v.city}
                </p>
                {v.next ? (
                  <p className="pt-1 text-sm font-medium text-brand">
                    Next: {fmtNext(v.next)}
                  </p>
                ) : null}
                {typeof v.price === "number" ? (
                  <p className="text-sm font-semibold text-foreground">
                    {fromPriceLabel(v.price)}
                  </p>
                ) : null}
              </div>
            </article>
          </Link>
        ))}
      </section>

      {between.length > 0 ? (
        <section className="mt-14 border-t border-border pt-8">
          <h2 className="text-lg font-semibold">Venues between dates</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            We run at these regularly — nothing on the schedule right now. New dates
            are added often.
          </p>
          <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
            {between.map((b) => (
              <li key={b.slug}>
                <Link
                  to={`/locations/${b.slug}`}
                  className="text-sm text-muted-foreground hover:text-primary hover:underline"
                >
                  {b.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <GoogleReviews
        max={3}
        heading="Loved across Arizona"
        className="mt-16 rounded-2xl border-t-0"
      />
    </main>
  );
}
