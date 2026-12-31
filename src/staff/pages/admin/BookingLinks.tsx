import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { staffApi, type BookingLinkDiscount, type BookingLinkGiftCert, type BookingLinkSession } from "../../api";
import { errMessage, money, shortDay } from "../../format";
import { fmtTime } from "@/lib/sessions";
import { discountCentsFor } from "@/lib/bookingApi";
import { useStaff } from "../../StaffContext";

/**
 * Booking links — the simple, human-friendly side of the deep-linkable
 * checkout. Pick a session, optionally bake in a discount code, copy a
 * ready-to-share /checkout?s=…&code=… link for an ad, email or text. (Sarah
 * or Shellie can also ask Claude/an agent to build the same link; this is the
 * no-typing path for when they'd rather do it themselves.)
 */
export default function AdminBookingLinks() {
  const { staff: me } = useStaff();
  const [sessions, setSessions] = useState<BookingLinkSession[] | null>(null);
  const [discounts, setDiscounts] = useState<BookingLinkDiscount[]>([]);
  const [giftCerts, setGiftCerts] = useState<BookingLinkGiftCert[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");

  // Per-session chosen discount code ("" = none).
  const [chosen, setChosen] = useState<Record<string, string>>({});

  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await staffApi.admin.bookingLinks();
      setSessions(res.sessions);
      setDiscounts(res.discounts);
      setGiftCerts(res.giftCertificates);
    } catch (err) {
      setError(errMessage(err, "Couldn't load booking links."));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!me) return null;
  if (me.role !== "admin") return <p className="text-sm text-muted-foreground">Admins only.</p>;

  return (
    <div className="space-y-6">
      <div>
        <Link to="/staff/admin/shifts" className="text-sm text-brand hover:underline">
          ← Schedule
        </Link>
        <h1 className="mt-2 text-2xl font-bold text-brand-dark sm:text-3xl">Booking links</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Pick an event below and hit <strong>Copy link</strong>. Paste it into an ad, email or text and the
          customer lands straight on a ready-to-pay checkout for that exact date, time and place — no searching.
          Add a discount code to bake it right into the link (it applies on its own, nothing to type).
        </p>
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            Upcoming events {sessions ? <span className="text-muted-foreground">({sessions.length})</span> : null}
          </CardTitle>
          <CardDescription>
            These are the native-checkout sessions (not FareHarbor). New ones appear here automatically.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {!sessions ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">Loading…</p>
          ) : sessions.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">
              No upcoming native-checkout events yet. Once a session is set up, it shows here.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {sessions.map((s) => (
                <SessionRow
                  key={s.sessionId}
                  session={s}
                  discounts={discounts}
                  origin={origin}
                  code={chosen[s.sessionId] || ""}
                  onCode={(code) => setChosen((p) => ({ ...p, [s.sessionId]: code }))}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Gift certificates</CardTitle>
          <CardDescription>
            Share the buy-a-gift link so anyone can purchase one. Issued certificates and their balances show below.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <CopyLinkRow label="Buy-a-gift page" url={origin ? `${origin}/gift` : ""} />
          {giftCerts.length === 0 ? (
            <p className="text-sm text-muted-foreground">None issued yet.</p>
          ) : (
            <ul className="divide-y divide-border rounded-md border">
              {giftCerts.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-mono font-medium">{g.code}</p>
                    <p className="text-xs text-muted-foreground">
                      {g.purchaserName ? `From ${g.purchaserName}` : "—"}
                      {g.recipientName ? ` · for ${g.recipientName}` : ""} · {shortDay(g.createdAt)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium">
                      {money(g.balanceCents)} left
                      {g.balanceCents !== g.initialCents ? (
                        <span className="text-xs font-normal text-muted-foreground"> of {money(g.initialCents)}</span>
                      ) : null}
                    </p>
                    {g.status !== "active" ? <p className="text-xs text-amber-700">Disabled</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Discount codes are set up with your developer or by asking Claude. Expired or disabled codes aren't offered
        here, and every link is re-checked at checkout — so a customer never gets a price that isn't real.
      </p>
    </div>
  );
}

function CopyLinkRow({ label, url }: { label: string; url: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-md border border-input bg-muted/40 px-2 py-1.5 font-mono text-xs"
        />
        <Button size="sm" onClick={copy} disabled={!url}>
          {copied ? "Copied!" : "Copy link"}
        </Button>
      </div>
    </div>
  );
}

function SessionRow({
  session: s,
  discounts,
  origin,
  code,
  onCode,
}: {
  session: BookingLinkSession;
  discounts: BookingLinkDiscount[];
  origin: string;
  code: string;
  onCode: (code: string) => void;
}) {
  const [copied, setCopied] = useState(false);

  // Codes that apply to this product (org-wide, or scoped to it) and are live.
  const options = useMemo(
    () => discounts.filter((d) => d.live && (d.productId == null || d.productId === s.productId)),
    [discounts, s.productId],
  );

  const applied = options.find((d) => d.code === code) || null;
  const path = `/checkout?s=${encodeURIComponent(s.sessionId)}${applied ? `&code=${encodeURIComponent(applied.code)}` : ""}`;
  const fullUrl = (origin || "") + path;

  // Preview what the customer pays for one ticket (incl. tax + our fee).
  const subtotal = s.priceCents;
  const discountCents = applied ? discountCentsFor(applied.kind, applied.value, subtotal) : 0;
  const taxable = subtotal - discountCents;
  const perTicket = taxable + Math.round(taxable * s.taxRate) + Math.round(taxable * s.feeRate);

  async function copy() {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(fullUrl);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 text-sm">
          <p className="font-medium">
            {s.title}
            {s.soldOut ? (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-normal text-amber-800">
                Sold out
              </span>
            ) : (
              <span className="ml-2 text-xs font-normal text-muted-foreground">{s.remaining} left</span>
            )}
          </p>
          <p className="text-muted-foreground">
            {shortDay(s.startAt)} · {fmtTime(s.startAt)}
            {s.venueKey ? ` · ${s.venueKey}` : ""}
          </p>
          <p className="text-muted-foreground">{money(s.priceCents)} per ticket</p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <label className="block text-xs font-medium text-muted-foreground" htmlFor={`code-${s.sessionId}`}>
            Discount code (optional)
          </label>
          <select
            id={`code-${s.sessionId}`}
            value={code}
            onChange={(e) => onCode(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="">No discount</option>
            {options.map((d) => (
              <option key={d.id} value={d.code}>
                {d.code} — {discountLabel(d)}
                {d.description ? ` (${d.description})` : ""}
              </option>
            ))}
          </select>
        </div>
        {applied ? (
          <p className="pb-1.5 text-xs text-brand">
            Customer pays about <strong>{money(perTicket)}</strong> / ticket
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          readOnly
          value={fullUrl}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-md border border-input bg-muted/40 px-2 py-1.5 font-mono text-xs"
        />
        <Button size="sm" onClick={copy} disabled={!origin}>
          {copied ? "Copied!" : "Copy link"}
        </Button>
      </div>
    </li>
  );
}

function discountLabel(d: BookingLinkDiscount): string {
  return d.kind === "percent" ? `${d.value}% off` : `${money(d.value)} off`;
}
