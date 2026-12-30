import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BookOpen, Check, ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ApiError, staffApi, type PlaybookAck } from "../api";
import { useStaff } from "../StaffContext";
import { booksForSkills, PLAYBOOKS, PLAYBOOKS_BY_KEY, type Block, type Playbook, type PlaybookKey } from "../playbooks";

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  } catch {
    return iso;
  }
}

type AckStatus = "read" | "updated" | "unread";
function statusFor(book: Playbook, acks: PlaybookAck[]): { status: AckStatus; ack?: PlaybookAck } {
  const ack = acks.find((a) => a.bookKey === book.key);
  if (!ack) return { status: "unread" };
  return { status: ack.bookVersion === book.version ? "read" : "updated", ack };
}

export default function Handbook() {
  const { staff } = useStaff();
  const [params] = useSearchParams();
  const [acks, setAcks] = useState<PlaybookAck[] | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let live = true;
    staffApi
      .playbook()
      .then((r) => live && setAcks(r.acks))
      .catch(() => live && setLoadError(true));
    return () => {
      live = false;
    };
  }, []);

  if (!staff) return null;

  const keyParam = params.get("key");
  const book = keyParam && keyParam in PLAYBOOKS_BY_KEY ? PLAYBOOKS_BY_KEY[keyParam as PlaybookKey] : null;

  if (book) {
    return <BookReader book={book} acks={acks ?? []} setAcks={setAcks} loadError={loadError} />;
  }
  return <BookList skills={staff.skills} acks={acks} />;
}

function BookList({ skills, acks }: { skills: Playbook["forSkills"]; acks: PlaybookAck[] | null }) {
  const mine = booksForSkills(skills);
  const mineKeys = new Set(mine.map((b) => b.key));
  const others = PLAYBOOKS.filter((b) => !mineKeys.has(b.key));

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-brand-dark">Your handbook</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Read each book for your role, then tick that you've read and understood it. Sarah can see who's done it.
        </p>
      </div>
      <div className="space-y-3">
        {mine.map((b) => (
          <BookCard key={b.key} book={b} acks={acks} />
        ))}
      </div>
      {others.length > 0 ? (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Also available</h2>
          {others.map((b) => (
            <BookCard key={b.key} book={b} acks={acks} muted />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function BookCard({ book, acks, muted }: { book: Playbook; acks: PlaybookAck[] | null; muted?: boolean }) {
  const { status, ack } = acks ? statusFor(book, acks) : { status: "unread" as AckStatus, ack: undefined };
  return (
    <Link to={`/staff/handbook?key=${book.key}`} className="block">
      <Card className={`transition-colors hover:border-brand ${muted ? "opacity-90" : ""}`}>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-lg text-brand-dark">
                <BookOpen className="size-4 shrink-0 text-brand" aria-hidden />
                {book.title}
              </CardTitle>
              <CardDescription className="mt-1">{book.subtitle}</CardDescription>
            </div>
            {acks ? <StatusPill status={status} ack={ack} /> : null}
          </div>
        </CardHeader>
      </Card>
    </Link>
  );
}

function StatusPill({ status, ack }: { status: AckStatus; ack?: PlaybookAck }) {
  if (status === "read") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
        <Check className="size-3.5" aria-hidden /> Read
      </span>
    );
  }
  if (status === "updated") {
    return (
      <span className="inline-flex shrink-0 items-center rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
        Updated — re-read
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
      Not read yet
    </span>
  );
}

function BookReader({
  book,
  acks,
  setAcks,
  loadError,
}: {
  book: Playbook;
  acks: PlaybookAck[];
  setAcks: React.Dispatch<React.SetStateAction<PlaybookAck[] | null>>;
  loadError: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { status, ack } = statusFor(book, acks);

  async function confirm() {
    setSaving(true);
    setError(null);
    try {
      const r = await staffApi.ackPlaybook(book.key, book.version);
      setAcks((prev) => [...(prev ?? []).filter((a) => a.bookKey !== book.key), r.ack]);
    } catch (e) {
      setError(e instanceof ApiError && e.message ? e.message : "Couldn't save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link to="/staff/handbook" className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">
        <ChevronLeft className="size-4" aria-hidden /> All handbooks
      </Link>

      {/* Cover */}
      <div className="rounded-2xl bg-brand-dark px-6 py-8 text-white">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/60">Staff Book · {book.title}</p>
        <h1 className="mt-2 font-serif text-3xl font-bold">{book.title}</h1>
        <p className="mt-2 max-w-md text-sm text-white/80">{book.subtitle}</p>
      </div>

      {book.intro ? (
        <p className="mt-4 rounded-lg bg-muted px-4 py-3 text-sm italic text-muted-foreground">{book.intro}</p>
      ) : null}

      {/* A note from Sarah */}
      <section className="mt-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand">A note from Sarah</p>
        <p className="mt-2 text-lg font-medium italic leading-snug text-brand-dark">{book.note.quote}</p>
        <div className="mt-3 space-y-2 text-sm leading-relaxed text-foreground">
          {book.note.body.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
        <p className="mt-3 font-serif text-xl italic text-brand">Sarah</p>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Sarah Williams, Founder</p>
      </section>

      {/* Sections */}
      <div className="mt-8 space-y-8">
        {book.sections.map((s) => (
          <section key={s.n} className="scroll-mt-20">
            <div className="flex items-baseline gap-3">
              <span className="font-serif text-2xl font-light text-brand">{s.n}</span>
              <h2 className="font-serif text-xl font-bold text-brand-dark">{s.title}</h2>
            </div>
            <div className="mt-1 h-px w-10 bg-brand/40" />
            <div className="mt-3 space-y-3">
              {s.blocks.map((b, i) => (
                <BlockView key={i} block={b} />
              ))}
            </div>
          </section>
        ))}
      </div>

      {/* Acknowledgement */}
      <div className="mt-10 rounded-2xl border border-border bg-white p-5">
        {status === "read" ? (
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <Check className="size-4" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-medium text-brand-dark">You've read and understood this book.</p>
              {ack ? <p className="text-xs text-muted-foreground">Recorded {fmtDate(ack.ackedAt)}.</p> : null}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {status === "updated" && ack ? (
              <p className="text-sm text-amber-700">
                This book has been updated since you last read it on {fmtDate(ack.ackedAt)}. Please read it again and re-confirm.
              </p>
            ) : null}
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-5 shrink-0 accent-[#1f3a4d]"
                checked={false}
                disabled={saving || loadError}
                onChange={(e) => {
                  if (e.target.checked) void confirm();
                }}
              />
              <span>
                <span className="font-medium text-brand-dark">I've read and understood the {book.title} handbook.</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">Sarah can see that you've confirmed this.</span>
              </span>
            </label>
            {saving ? <p className="text-xs text-muted-foreground">Saving…</p> : null}
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            {loadError ? (
              <p className="text-xs text-destructive">Couldn't check your handbook status. Reload the page and try again.</p>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

function BlockView({ block }: { block: Block }) {
  switch (block.k) {
    case "p":
      return <p className="text-sm leading-relaxed text-foreground">{block.text}</p>;
    case "callout":
      return (
        <p className="rounded-lg border-l-4 border-brand/50 bg-muted px-4 py-3 text-sm leading-relaxed text-foreground">
          {block.text}
        </p>
      );
    case "sub":
      return <h3 className="pt-1 text-xs font-semibold uppercase tracking-wide text-brand">{block.text}</h3>;
    case "steps":
      return (
        <ol className="space-y-2">
          {block.items.map((it, i) => (
            <li key={i} className="flex gap-3 text-sm leading-relaxed text-foreground">
              <span className="w-5 shrink-0 font-serif text-brand">{i + 1}</span>
              <span>{it}</span>
            </li>
          ))}
        </ol>
      );
    case "list":
      return (
        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-foreground marker:text-brand">
          {block.items.map((it, i) => (
            <li key={i}>{it}</li>
          ))}
        </ul>
      );
    case "check":
      return (
        <ul className="space-y-1.5">
          {block.items.map((it, i) => (
            <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-foreground">
              <span className="mt-0.5 inline-block size-4 shrink-0 rounded-sm border border-brand/50" aria-hidden />
              <span>{it}</span>
            </li>
          ))}
        </ul>
      );
    case "rows":
      return (
        <div className="divide-y divide-border rounded-lg border border-border">
          {block.rows.map((r, i) => (
            <div key={i} className="flex flex-col gap-0.5 px-3 py-2.5 sm:flex-row sm:gap-4">
              <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-brand sm:w-24 sm:pt-0.5">
                {r.label}
              </span>
              <span className="text-sm leading-relaxed text-foreground">
                {r.body}
                {r.note ? (
                  <span className="mt-0.5 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{r.note}</span>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      );
    case "quote":
      return (
        <div className="border-l-2 border-brand/40 pl-4">
          {block.label ? (
            <p className="text-[11px] font-semibold uppercase tracking-wide text-brand">{block.label}</p>
          ) : null}
          <p className="mt-1 text-sm italic leading-relaxed text-foreground">“{block.text}”</p>
        </div>
      );
    default:
      return null;
  }
}
