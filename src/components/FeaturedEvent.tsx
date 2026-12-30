import { Link } from "react-router-dom";
import FareHarborButton from "@/components/FareHarborButton";
import { cityClasses, nextCitySessionIso } from "@/data/city-classes";
import { fmtDateHeader, fmtTime, useUpcomingSessions } from "@/lib/sessions";
import { experiences } from "@/data/locations";
import { venueImageAlt } from "@/data/location-seo";

const FALLBACK_IMAGE = "/floating-boards-sunset.jpg";

interface FeaturedItem {
  key: string;
  slug: string;
  title: string;
  venue: string;
  city: string;
  image?: string;
  note?: string;
  itemId?: number;
  iso: string;
}

/**
 * Highlights upcoming FEATURED EVENTS, surfaced regardless of how far out the
 * date is so a big event isn't buried at the bottom of a date-sorted list:
 * - static city-classes entries that book through FareHarbor (Witches
 *   Regatta, Santa Paddle, Salt River outing…), and
 * - FareHarbor venues flagged `featuredEvent: true` in src/data/locations.ts
 *   (their next scheduled date; e.g. Kiwanis).
 * Renders nothing if there's no upcoming featured event.
 */
export default function FeaturedEvent({ className = "" }: { className?: string }) {
  const sessions = useUpcomingSessions();

  const fromCityClasses: FeaturedItem[] = cityClasses
    .filter((c) => typeof c.fareharborItemId === "number")
    .flatMap((c) => {
      const iso = nextCitySessionIso(c);
      return iso
        ? [{ key: c.id, slug: c.slug, title: c.title, venue: c.venue, city: c.city, image: c.image, note: c.note, itemId: c.fareharborItemId, iso }]
        : [];
    });

  const fromVenues: FeaturedItem[] = experiences
    .filter((e) => e.featuredEvent)
    .flatMap((e) => {
      const iso = sessions
        .filter((s) => s.itemId === e.itemId)
        .map((s) => s.startAt)
        .sort()[0];
      return iso
        ? [{ key: `fh-${e.itemId}`, slug: e.slug, title: e.title, venue: e.venue, city: e.city, image: e.image, note: e.blurb, itemId: e.itemId, iso }]
        : [];
    });

  const upcoming = [...fromCityClasses, ...fromVenues].sort((a, b) => a.iso.localeCompare(b.iso));

  if (upcoming.length === 0) return null;

  return (
    <section className={`mx-auto max-w-5xl space-y-6 px-4 ${className}`}>
      {upcoming.map((c) => (
        <div
          key={c.key}
          className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm md:grid md:grid-cols-2"
        >
          <Link to={`/locations/${c.slug}`} className="block">
            <img
              src={c.image || FALLBACK_IMAGE}
              alt={venueImageAlt(c.title, c.venue, c.city)}
              loading="lazy"
              className="h-56 w-full cursor-pointer object-cover md:h-full"
            />
          </Link>
          <div className="flex flex-col justify-center space-y-3 p-6 md:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand">
              Featured event
            </p>
            <Link to={`/locations/${c.slug}`}>
              <h2 className="cursor-pointer text-2xl font-bold leading-snug hover:text-brand-dark md:text-3xl">
                {c.title}
              </h2>
            </Link>
            <p className="text-sm font-medium text-foreground">
              {fmtDateHeader(c.iso)} · {fmtTime(c.iso)}
              {c.venue ? ` · ${c.venue}` : ""}
            </p>
            {c.note ? (
              <p className="line-clamp-3 text-sm text-muted-foreground">{c.note}</p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {c.itemId ? (
                <FareHarborButton
                  itemId={c.itemId}
                  placement="featured_event"
                  className="inline-flex cursor-pointer items-center justify-center rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  Book your spot
                </FareHarborButton>
              ) : null}
              <Link
                to={`/locations/${c.slug}`}
                className="inline-flex items-center justify-center rounded-full border border-primary px-6 py-2.5 text-sm font-semibold text-primary hover:bg-primary/10"
              >
                Learn more →
              </Link>
            </div>
          </div>
        </div>
      ))}
    </section>
  );
}
