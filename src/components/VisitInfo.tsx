import { ARRIVAL, MEETING_SPOT, TIMELINE, WHAT_TO_BRING } from "@/data/visit-info";

/**
 * What to expect (the hour, step by step), what to bring, and arrival — shown
 * on floating sound bath location pages whose own copy is thin (see
 * THIN_PAGE_WORDS in src/pages/locations/[slug].tsx).
 */
export default function VisitInfo({ venue }: { venue: string }) {
  return (
    <div className="space-y-8 border-t border-border pt-6">
      <section className="space-y-3">
        <h2 className="text-xl font-bold">What to expect</h2>
        <p className="text-muted-foreground">
          A floating sound bath{venue ? ` at ${venue}` : ""} runs about an hour, with
          about 55 minutes on the water:
        </p>
        <ol className="space-y-2">
          {TIMELINE.map((t) => (
            <li key={t.when} className="grid grid-cols-[9rem_1fr] gap-3 text-sm">
              <span className="font-semibold text-foreground">{t.when}</span>
              <span className="text-muted-foreground">{t.what}</span>
            </li>
          ))}
        </ol>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-bold">What to bring</h2>
        <p className="text-muted-foreground">{WHAT_TO_BRING}</p>
      </section>
      <section className="space-y-2">
        <h2 className="text-xl font-bold">Arrival</h2>
        <p className="text-muted-foreground">
          {ARRIVAL} {MEETING_SPOT}
        </p>
      </section>
    </div>
  );
}
