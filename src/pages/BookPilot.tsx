import { useEffect, useState } from "react";
import Seo from "@/components/Seo";
import BookCheckout from "@/components/BookCheckout";
import {
  getBookingAvailability,
  fmtUSD,
  type BookingSession,
} from "@/lib/bookingApi";
import { fmtDateHeader, fmtTime } from "@/lib/sessions";

/**
 * Native booking PILOT page — paddleboard mat rentals, on Square (sandbox).
 * Noindex, not linked from anywhere. This proves the full flow end-to-end
 * (availability → checkout → Square charge → confirmation) WITHOUT touching the
 * live FareHarbor calendar. Splicing native sessions into the public calendar is
 * the next step, once this is signed off in sandbox.
 */
const PILOT_PRODUCT = "prod_mat_rental";

export default function BookPilot() {
  const [sessions, setSessions] = useState<BookingSession[] | null>(null);
  const [selected, setSelected] = useState<BookingSession | null>(null);

  useEffect(() => {
    let cancelled = false;
    getBookingAvailability(PILOT_PRODUCT).then((s) => {
      if (!cancelled) setSessions(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <Seo
        title="Book a mat rental (pilot)"
        description="Native booking pilot."
        noindex
      />
      <div className="mb-6 rounded-lg border border-dashed border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
        Internal pilot — native Square checkout (sandbox test mode). Not linked publicly.
      </div>

      <h1 className="text-2xl font-semibold tracking-tight">Paddleboard Mat Rental</h1>
      <p className="mt-1 text-muted-foreground">Pick a time, then pay securely on the page.</p>

      {sessions === null && <p className="mt-6 text-sm text-muted-foreground">Loading availability…</p>}

      {sessions !== null && sessions.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground">
          No sessions scheduled yet. (Create one in the bookings DB to test.)
        </p>
      )}

      {sessions && sessions.length > 0 && (
        <div className="mt-6 space-y-3">
          {sessions.map((s) => {
            const isSel = selected?.sessionId === s.sessionId;
            return (
              <div key={s.sessionId} className="rounded-xl border p-4">
                <button
                  type="button"
                  disabled={s.soldOut}
                  onClick={() => setSelected(isSel ? null : s)}
                  className="flex w-full items-center justify-between text-left disabled:opacity-50"
                >
                  <span>
                    <span className="font-medium">{fmtDateHeader(s.startAt)}</span>
                    <span className="ml-2 text-muted-foreground">{fmtTime(s.startAt)}</span>
                  </span>
                  <span className="text-sm">
                    {s.soldOut ? (
                      <span className="text-red-600">Sold out</span>
                    ) : (
                      <>
                        <span className="font-medium">{fmtUSD(s.priceCents)}</span>
                        <span className="ml-2 text-muted-foreground">{s.remaining} left</span>
                      </>
                    )}
                  </span>
                </button>

                {isSel && !s.soldOut && (
                  <div className="mt-4 border-t pt-4">
                    <BookCheckout session={s} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
