import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Seo from "@/components/Seo";
import BookCheckout from "@/components/BookCheckout";
import { getBookingSession, fmtUSD, type BookingSession } from "@/lib/bookingApi";
import { fmtDateHeader, fmtTime } from "@/lib/sessions";
import { experiences } from "@/data/locations";

/**
 * Deep-linkable checkout. The specific event is fed in via the URL:
 *   /checkout?s=<sessionId>[&qty=<n>]
 * so a single link — from an ad, the calendar, or a location page — lands the
 * customer straight on a ready-to-pay page. Date, time, location, product and
 * price per ticket are all derived from the session id here; the customer only
 * chooses quantity (and, next, discount code / gift certificate) and pays.
 *
 * Client-only (excluded from SSG prerender in vite.config.ts) and noindexed.
 */
export default function Checkout() {
  const [params] = useSearchParams();
  const sessionId = params.get("s") || "";
  const qtyParam = Math.trunc(Number(params.get("qty"))) || 1;
  const codeParam = params.get("code") || "";

  const [session, setSession] = useState<BookingSession | null>(null);
  // Always start in "loading" so the prerendered shell and the first client
  // paint match (this route is client-only; branching the initial state on the
  // query string would cause a hydration mismatch). The effect resolves it.
  const [state, setState] = useState<"loading" | "ready" | "notfound">("loading");

  useEffect(() => {
    if (!sessionId) {
      setState("notfound");
      return;
    }
    let cancelled = false;
    getBookingSession(sessionId).then((s) => {
      if (cancelled) return;
      setSession(s);
      setState(s ? "ready" : "notfound");
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <Seo title="Checkout" description="Secure booking checkout." noindex />

      {state === "loading" && (
        <p className="text-sm text-muted-foreground">Loading your booking…</p>
      )}

      {state === "notfound" && (
        <div className="rounded-xl border bg-muted/30 p-6 text-center">
          <h1 className="text-lg font-semibold">This booking link isn't valid</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            It may have expired or already been used. Browse what's on and pick a time to continue.
          </p>
          <a href="/calendar" className="mt-4 inline-block text-sm font-medium underline">
            See the calendar
          </a>
        </div>
      )}

      {state === "ready" && session && (
        <Ready session={session} initialQty={qtyParam} initialCode={codeParam} />
      )}
    </div>
  );
}

function Ready({
  session,
  initialQty,
  initialCode,
}: {
  session: BookingSession;
  initialQty: number;
  initialCode: string;
}) {
  const bookable = session.bookable ?? (!session.soldOut && !session.past);

  // Someone may land straight here (ad / shared link) without seeing the venue
  // page, so offer a way back to it. Map the session's FareHarbor item id to the
  // editorial /locations/<slug> page.
  const venueSlug =
    session.fareharborItemId != null
      ? experiences.find((e) => e.itemId === session.fareharborItemId)?.slug
      : undefined;

  return (
    <div className="space-y-6">
      {/* Event summary — everything fed in from the link, not re-picked here. */}
      <div className="rounded-xl border p-5">
        {venueSlug ? (
          <Link to={`/locations/${venueSlug}`} className="group">
            <h1 className="text-2xl font-semibold tracking-tight group-hover:underline">
              {session.title}
            </h1>
          </Link>
        ) : (
          <h1 className="text-2xl font-semibold tracking-tight">{session.title}</h1>
        )}
        <dl className="mt-3 space-y-1 text-sm">
          <SummaryRow label="When" value={`${fmtDateHeader(session.startAt)} · ${fmtTime(session.startAt)}`} />
          {session.venueKey && <SummaryRow label="Where" value={session.venueKey} />}
          <SummaryRow label="Price" value={`${fmtUSD(session.priceCents)} per ticket`} />
        </dl>
        {venueSlug ? (
          <Link
            to={`/locations/${venueSlug}`}
            className="mt-3 inline-block text-sm font-semibold text-primary hover:underline"
          >
            More info about this venue →
          </Link>
        ) : null}
      </div>

      {bookable ? (
        <BookCheckout session={session} initialQty={initialQty} initialCode={initialCode} />
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-center text-sm text-amber-800">
          <p className="font-medium">
            {session.soldOut ? "This session is sold out." : "This session is no longer available."}
          </p>
          <a href="/calendar" className="mt-3 inline-block font-medium underline">
            Find another time
          </a>
        </div>
      )}
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <dt className="w-16 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
