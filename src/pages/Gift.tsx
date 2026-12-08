import { useEffect, useRef, useState } from "react";
import Seo from "@/components/Seo";
import { Button } from "@/components/ui/button";
import { fmtUSD, postGiftPurchase, type GiftPurchaseResult } from "@/lib/bookingApi";
import { SQUARE_ENV, squareConfigured, mountSquareCard, type SquareCard } from "@/lib/squareWeb";

/**
 * Buy a gift certificate. A stored-value balance (our own, in D1) the recipient
 * redeems in the native checkout. Face value only — no tax or fee at purchase.
 * Client-only (excluded from SSG prerender in vite.config.ts) and noindexed.
 */
const PRESETS = [5000, 7500, 10000, 15000];

export default function Gift() {
  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <Seo title="Gift a Desert Paddleboards experience" description="Buy a Desert Paddleboards gift certificate." noindex />
      <h1 className="text-2xl font-semibold tracking-tight">Gift a Desert Paddleboards experience</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        A gift certificate they can put toward any booking — floating soundbaths, SUP, fitness or rentals. You'll get a
        code to share right away.
      </p>
      <div className="mt-6">
        <GiftPurchase />
      </div>
    </div>
  );
}

function GiftPurchase() {
  const cardRef = useRef<HTMLDivElement>(null);
  const cardInstance = useRef<SquareCard | null>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const [cardReady, setCardReady] = useState(false);

  const [preset, setPreset] = useState<number | "custom">(PRESETS[2]);
  const [customDollars, setCustomDollars] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [message, setMessage] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GiftPurchaseResult | null>(null);

  const amountCents = preset === "custom" ? Math.round((Number(customDollars) || 0) * 100) : preset;
  const amountValid = amountCents >= 2500 && amountCents <= 50000 && amountCents % 100 === 0;

  useEffect(() => {
    if (!result || typeof window === "undefined") return;
    successRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [result]);

  // Mount the Square card field once.
  useEffect(() => {
    if (!squareConfigured || result) return;
    let cancelled = false;
    (async () => {
      try {
        if (!cardRef.current) return;
        const card = await mountSquareCard(cardRef.current);
        if (cancelled) {
          card.destroy?.();
          return;
        }
        cardInstance.current = card;
        setCardReady(true);
      } catch {
        if (!cancelled) setError("Couldn't load the secure card field. Please refresh and try again.");
      }
    })();
    return () => {
      cancelled = true;
      try {
        cardInstance.current?.destroy?.();
      } catch {
        /* ignore */
      }
      cardInstance.current = null;
    };
  }, [result]);

  async function handlePay() {
    setError(null);
    if (!amountValid) return setError("Choose an amount between $25 and $500 (whole dollars).");
    if (!buyerName.trim()) return setError("Please enter your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(buyerEmail)) return setError("Please enter a valid email.");
    if (recipientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(recipientEmail)) {
      return setError("That recipient email doesn't look right.");
    }
    if (!cardInstance.current) return setError("The card field isn't ready yet.");

    setSubmitting(true);
    try {
      const tok = await cardInstance.current.tokenize();
      if (tok.status !== "OK" || !tok.token) {
        throw new Error(tok.errors?.[0]?.message || "Please check your card details.");
      }
      const r = await postGiftPurchase({
        amountCents,
        buyerName: buyerName.trim(),
        buyerEmail: buyerEmail.trim(),
        recipientName: recipientName.trim() || undefined,
        recipientEmail: recipientEmail.trim() || undefined,
        message: message.trim() || undefined,
        cardToken: tok.token,
      });
      setResult(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div ref={successRef} className="scroll-mt-24 rounded-xl border border-green-200 bg-green-50 p-6 text-center">
        <h3 className="text-lg font-semibold text-green-800">Gift certificate ready 🎁</h3>
        <p className="mt-1 text-sm text-green-700">{fmtUSD(result.balanceCents)} certificate purchased.</p>
        <div className="mt-3 rounded-lg border border-green-300 bg-white p-3">
          <p className="text-xs text-muted-foreground">Gift code</p>
          <p className="font-mono text-xl font-bold tracking-wider text-green-900">{result.code}</p>
        </div>
        <p className="mt-3 text-xs text-green-700">
          Share this code with the recipient — they enter it at checkout. Keep a copy; it's their balance.
        </p>
        {result.receiptUrl && (
          <a className="mt-3 inline-block text-sm font-medium underline" href={result.receiptUrl} target="_blank" rel="noreferrer">
            View Square receipt
          </a>
        )}
      </div>
    );
  }

  if (!squareConfigured) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Payments aren't configured in this environment yet.
      </div>
    );
  }

  const inputCls =
    "w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1 text-sm font-medium">Amount</div>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setPreset(c)}
              className={`rounded-md border px-4 py-2 text-sm font-medium ${
                preset === c ? "border-primary bg-primary/10" : "border-input hover:bg-muted"
              }`}
            >
              {fmtUSD(c)}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPreset("custom")}
            className={`rounded-md border px-4 py-2 text-sm font-medium ${
              preset === "custom" ? "border-primary bg-primary/10" : "border-input hover:bg-muted"
            }`}
          >
            Custom
          </button>
        </div>
        {preset === "custom" && (
          <div className="mt-2 flex items-center gap-2">
            <span className="text-sm text-muted-foreground">$</span>
            <input
              className={inputCls + " max-w-[8rem]"}
              inputMode="numeric"
              placeholder="100"
              value={customDollars}
              onChange={(e) => setCustomDollars(e.target.value.replace(/[^\d]/g, ""))}
            />
            <span className="text-xs text-muted-foreground">$25–$500</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 text-sm font-medium">
          Your name
          <input className={inputCls + " mt-1"} value={buyerName} onChange={(e) => setBuyerName(e.target.value)} autoComplete="name" />
        </label>
        <label className="col-span-2 text-sm font-medium">
          Your email (receipt)
          <input className={inputCls + " mt-1"} type="email" value={buyerEmail} onChange={(e) => setBuyerEmail(e.target.value)} autoComplete="email" />
        </label>
        <label className="text-sm font-medium">
          Recipient name (optional)
          <input className={inputCls + " mt-1"} value={recipientName} onChange={(e) => setRecipientName(e.target.value)} />
        </label>
        <label className="text-sm font-medium">
          Recipient email (optional)
          <input className={inputCls + " mt-1"} type="email" value={recipientEmail} onChange={(e) => setRecipientEmail(e.target.value)} />
        </label>
        <label className="col-span-2 text-sm font-medium">
          Gift message (optional)
          <textarea className={inputCls + " mt-1"} rows={2} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>
      </div>

      <div>
        <div className="mb-1 text-sm font-medium">Card</div>
        <div ref={cardRef} className="min-h-[48px] rounded-md border border-input bg-background p-2" />
        {!cardReady && <p className="mt-1 text-xs text-muted-foreground">Loading secure card field…</p>}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <Button className="w-full" disabled={submitting || !cardReady || !amountValid} onClick={handlePay}>
        {submitting ? "Processing…" : `Buy ${fmtUSD(amountValid ? amountCents : 0)} gift certificate`}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Secure payment by Square{SQUARE_ENV !== "production" ? " (sandbox test mode)" : ""}. No tax or fee on gift certificates.
      </p>
    </div>
  );
}
