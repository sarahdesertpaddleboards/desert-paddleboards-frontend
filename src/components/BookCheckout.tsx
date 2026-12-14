import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  type BookingSession,
  type AppliedDiscount,
  type AppliedGift,
  type CheckoutResult,
  postBookingCheckout,
  validateDiscount,
  validateGift,
  estimateTotalCents,
  discountCentsFor,
  fmtUSD,
} from "@/lib/bookingApi";
import { trackPurchase } from "@/lib/analytics";

/**
 * Native booking checkout using the Square Web Payments SDK (sandbox for the
 * pilot). SSG-safe: the SDK and all `window.Square` calls run only inside
 * effects/handlers, never at render or module load.
 *
 * Public build vars (not secrets):
 *   VITE_SQUARE_APP_ID       Square application id
 *   VITE_SQUARE_LOCATION_ID  location id
 *   VITE_SQUARE_ENV          "sandbox" (default) | "production"
 */
const ENV = (import.meta as unknown as { env: Record<string, string | undefined> }).env;
const APP_ID = ENV.VITE_SQUARE_APP_ID;
const LOCATION_ID = ENV.VITE_SQUARE_LOCATION_ID;
const SQ_ENV = (ENV.VITE_SQUARE_ENV || "sandbox").toLowerCase();
const SDK_SRC =
  SQ_ENV === "production"
    ? "https://web.squarecdn.com/v1/square.js"
    : "https://sandbox.web.squarecdn.com/v1/square.js";

// Minimal shape of the bits of the Square SDK we use.
type SquareCard = {
  attach: (el: HTMLElement) => Promise<void>;
  tokenize: () => Promise<{ status: string; token?: string; errors?: { message: string }[] }>;
  destroy?: () => void;
};
type SquarePayments = { card: () => Promise<SquareCard> };
declare global {
  interface Window {
    Square?: { payments: (appId: string, locationId: string) => SquarePayments };
  }
}

function loadSquareSdk(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.Square) return resolve();
    const existing = document.querySelector(`script[src="${SDK_SRC}"]`) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Square SDK failed to load")));
      return;
    }
    const s = document.createElement("script");
    s.src = SDK_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Square SDK failed to load"));
    document.head.appendChild(s);
  });
}

export default function BookCheckout({
  session,
  initialQty = 1,
  initialCode = "",
  onSuccess,
}: {
  session: BookingSession;
  /** Pre-fill the ticket quantity (e.g. from a `?qty=` deep link). */
  initialQty?: number;
  /** Pre-fill + auto-apply a discount code (e.g. from a `?code=` deep link). */
  initialCode?: string;
  onSuccess?: (r: CheckoutResult) => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const cardInstance = useRef<SquareCard | null>(null);
  const successRef = useRef<HTMLDivElement>(null);
  const [cardReady, setCardReady] = useState(false);

  const qtyCap = Math.min(10, Math.max(1, session.remaining));
  const [qty, setQty] = useState(() => Math.min(qtyCap, Math.max(1, Math.trunc(initialQty) || 1)));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [waiver, setWaiver] = useState(false);

  const [codeInput, setCodeInput] = useState(initialCode);
  const [applied, setApplied] = useState<AppliedDiscount | null>(null);
  const [codeMsg, setCodeMsg] = useState<string | null>(null);
  const [applyingCode, setApplyingCode] = useState(false);

  const [giftInput, setGiftInput] = useState("");
  const [appliedGift, setAppliedGift] = useState<AppliedGift | null>(null);
  const [giftMsg, setGiftMsg] = useState<string | null>(null);
  const [applyingGift, setApplyingGift] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckoutResult | null>(null);

  const configured = Boolean(APP_ID && LOCATION_ID);
  const maxQty = qtyCap;
  const subtotalCents = session.priceCents * qty;
  const discountCents = applied ? discountCentsFor(applied.kind, applied.value, subtotalCents) : 0;
  const totals = estimateTotalCents(session, qty, discountCents);
  // A gift certificate is tender: it pays down the TOTAL (after discount + tax +
  // fee). Recompute locally so it stays right if qty/discount change.
  const giftCents = appliedGift ? Math.min(appliedGift.balanceCents, totals.total) : 0;
  const amountDue = Math.max(0, totals.total - giftCents);

  // On a successful booking the form is replaced by the confirmation; scroll it
  // into view so the "You're booked" message is what the customer sees (the
  // checkout can be far down the page when it's reached via a deep link).
  useEffect(() => {
    if (!result || typeof window === "undefined") return;
    successRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [result]);

  // Mount the Square card field once.
  useEffect(() => {
    if (!configured || result) return;
    let cancelled = false;
    (async () => {
      try {
        await loadSquareSdk();
        if (cancelled || !window.Square || !cardRef.current) return;
        const payments = window.Square.payments(APP_ID as string, LOCATION_ID as string);
        const card = await payments.card();
        if (cancelled) return;
        await card.attach(cardRef.current);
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
  }, [configured, result]);

  // Validate + apply a discount code (button, or auto on mount for ?code=).
  async function applyCode(raw?: string) {
    const typed = (raw ?? codeInput).trim();
    setCodeMsg(null);
    if (!typed) {
      setApplied(null);
      return;
    }
    setApplyingCode(true);
    try {
      const v = await validateDiscount(session.sessionId, typed, qty);
      if (v.ok) {
        setApplied(v.discount);
        setCodeInput(v.discount.code);
      } else {
        setApplied(null);
        setCodeMsg(v.message);
      }
    } finally {
      setApplyingCode(false);
    }
  }

  // Auto-apply a code baked into the link (?code=…), once on mount.
  useEffect(() => {
    if (initialCode.trim()) applyCode(initialCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Validate + apply a gift certificate. Depends on the current discount (a gift
  // pays down the discounted total), so re-apply if the discount changes.
  async function applyGift(raw?: string) {
    const typed = (raw ?? giftInput).trim();
    setGiftMsg(null);
    if (!typed) {
      setAppliedGift(null);
      return;
    }
    setApplyingGift(true);
    try {
      const v = await validateGift(session.sessionId, typed, qty, applied?.code);
      if (v.ok) {
        setAppliedGift({ code: v.code, balanceCents: v.balanceCents });
        setGiftInput(v.code);
      } else {
        setAppliedGift(null);
        setGiftMsg(v.message);
      }
    } finally {
      setApplyingGift(false);
    }
  }

  async function handlePay() {
    setError(null);
    if (!name.trim()) return setError("Please enter your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return setError("Please enter a valid email.");
    if (session.waiverRequired && !waiver) return setError("Please accept the waiver to continue.");

    setSubmitting(true);
    try {
      // If a code is typed but not applied (or was changed), validate it now so
      // we never charge full price on a code the customer entered.
      let effectiveCode: string | undefined;
      const typed = codeInput.trim();
      if (typed) {
        if (applied && applied.code.toUpperCase() === typed.toUpperCase()) {
          effectiveCode = applied.code;
        } else {
          const v = await validateDiscount(session.sessionId, typed, qty);
          if (!v.ok) {
            setApplied(null);
            setCodeMsg(v.message);
            throw new Error(v.message);
          }
          setApplied(v.discount);
          effectiveCode = v.discount.code;
        }
      }

      // Re-validate the gift certificate (if any) against the final total so we
      // know exactly how much is left for the card — never charge full price on
      // a gift the customer applied.
      let effectiveGiftCode: string | undefined;
      let dueCents = totals.total;
      const giftTyped = giftInput.trim();
      if (giftTyped) {
        const v = await validateGift(session.sessionId, giftTyped, qty, effectiveCode);
        if (!v.ok) {
          setAppliedGift(null);
          setGiftMsg(v.message);
          throw new Error(v.message);
        }
        setAppliedGift({ code: v.code, balanceCents: v.balanceCents });
        effectiveGiftCode = giftTyped;
        dueCents = v.amountDueCents;
      }

      // Only tokenize a card when there's a balance left to charge.
      let cardToken: string | undefined;
      if (dueCents > 0) {
        if (!cardInstance.current) throw new Error("The card field isn't ready yet.");
        const tok = await cardInstance.current.tokenize();
        if (tok.status !== "OK" || !tok.token) {
          throw new Error(tok.errors?.[0]?.message || "Please check your card details.");
        }
        cardToken = tok.token;
      }

      const r = await postBookingCheckout({
        sessionId: session.sessionId,
        qty,
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        cardToken,
        waiverAccepted: waiver,
        code: effectiveCode,
        giftCode: effectiveGiftCode,
      });
      setResult(r);
      // Report real sales as revenue (GA4 + Meta). Only for live payments —
      // sandbox test bookings must never count as revenue.
      if (SQ_ENV === "production") {
        trackPurchase({
          transactionId: r.orderId,
          totalCents: r.amounts.total_cents,
          taxCents: r.amounts.tax_cents,
          itemId: session.fareharborItemId ?? session.sessionId,
          itemName: r.title,
          priceCents: session.priceCents,
          quantity: r.qty,
        });
      }
      onSuccess?.(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div ref={successRef} className="scroll-mt-24 rounded-xl border border-green-200 bg-green-50 p-6 text-center">
        <h3 className="text-lg font-semibold text-green-800">You're booked! 🎉</h3>
        <p className="mt-1 text-sm text-green-700">
          {result.qty} × {result.title} — {fmtUSD(result.amounts.total_cents)} paid.
        </p>
        {result.amounts.gift_cents > 0 && (
          <p className="mt-1 text-xs text-green-700">
            {fmtUSD(result.amounts.gift_cents)} covered by your gift certificate
            {result.amountChargedCents > 0 ? `, ${fmtUSD(result.amountChargedCents)} to your card` : " — nothing charged to a card"}.
          </p>
        )}
        <p className="mt-1 text-xs text-green-700">Confirmation #{result.orderId}</p>
        {result.receiptUrl && (
          <a className="mt-3 inline-block text-sm font-medium underline" href={result.receiptUrl} target="_blank" rel="noreferrer">
            View Square receipt
          </a>
        )}
      </div>
    );
  }

  if (!configured) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Payments aren't configured in this environment yet. Set <code>VITE_SQUARE_APP_ID</code> and{" "}
        <code>VITE_SQUARE_LOCATION_ID</code>.
      </div>
    );
  }

  const inputCls =
    "w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary";

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 text-sm font-medium">
          Quantity
          <select className={inputCls + " mt-1"} value={qty} onChange={(e) => setQty(Number(e.target.value))}>
            {Array.from({ length: maxQty }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 text-sm font-medium">
          Name
          <input className={inputCls + " mt-1"} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className="text-sm font-medium">
          Email
          <input className={inputCls + " mt-1"} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label className="text-sm font-medium">
          Phone (optional)
          <input className={inputCls + " mt-1"} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            Only used to reach you about weather or a last-minute change to your class.
          </span>
        </label>
      </div>

      <div className={amountDue === 0 && appliedGift ? "hidden" : undefined}>
        <div className="mb-1 text-sm font-medium">Card</div>
        <div ref={cardRef} className="rounded-md border border-input bg-background p-2 min-h-[48px]" />
        {!cardReady && <p className="mt-1 text-xs text-muted-foreground">Loading secure card field…</p>}
      </div>
      {amountDue === 0 && appliedGift && (
        <p className="text-sm text-green-700">Your gift certificate covers this booking — no card needed.</p>
      )}

      {session.waiverRequired && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={waiver} onChange={(e) => setWaiver(e.target.checked)} />
          <span>
            I accept the{" "}
            <a href="/terms" target="_blank" rel="noreferrer" className="font-medium underline">
              liability waiver and participation terms
            </a>
            .
          </span>
        </label>
      )}

      <div>
        <div className="mb-1 text-sm font-medium">Discount code</div>
        <div className="flex gap-2">
          <input
            className={inputCls}
            value={codeInput}
            placeholder="Enter code"
            autoCapitalize="characters"
            onChange={(e) => {
              setCodeInput(e.target.value);
              setApplied(null);
              setCodeMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyCode();
              }
            }}
          />
          <button
            type="button"
            onClick={() => applyCode()}
            disabled={applyingCode || !codeInput.trim()}
            className="shrink-0 rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
          >
            {applyingCode ? "Checking…" : "Apply"}
          </button>
        </div>
        {applied && discountCents > 0 && (
          <p className="mt-1 text-xs text-green-700">Code {applied.code} applied — {fmtUSD(discountCents)} off.</p>
        )}
        {codeMsg && <p className="mt-1 text-xs text-red-600">{codeMsg}</p>}
      </div>

      <div>
        <div className="mb-1 text-sm font-medium">Gift certificate</div>
        <div className="flex gap-2">
          <input
            className={inputCls}
            value={giftInput}
            placeholder="XXXX-XXXX-XXXX"
            autoCapitalize="characters"
            onChange={(e) => {
              setGiftInput(e.target.value);
              setAppliedGift(null);
              setGiftMsg(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyGift();
              }
            }}
          />
          <button
            type="button"
            onClick={() => applyGift()}
            disabled={applyingGift || !giftInput.trim()}
            className="shrink-0 rounded-md border border-input px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
          >
            {applyingGift ? "Checking…" : "Apply"}
          </button>
        </div>
        {appliedGift && giftCents > 0 && (
          <p className="mt-1 text-xs text-green-700">
            Gift certificate {appliedGift.code} applied — {fmtUSD(giftCents)} off ({fmtUSD(appliedGift.balanceCents)} balance).
          </p>
        )}
        {giftMsg && <p className="mt-1 text-xs text-red-600">{giftMsg}</p>}
      </div>

      <div className="rounded-lg bg-muted/50 p-3 text-sm">
        <Row label={`${fmtUSD(session.priceCents)} × ${qty}`} value={fmtUSD(totals.subtotal)} />
        {totals.discount > 0 && (
          <Row
            label={`Discount${applied ? ` (${applied.code})` : ""}`}
            value={`−${fmtUSD(totals.discount)}`}
          />
        )}
        <Row label={"Taxes & fees"} value={fmtUSD(totals.tax + totals.fee)} />
        <p className="text-[11px] leading-snug text-muted-foreground">
          Includes sales tax and the online booking &amp; payment-processing fee.
        </p>
        <div className="mt-1 flex justify-between border-t pt-1 font-semibold">
          <span>Total</span>
          <span>{fmtUSD(totals.total)}</span>
        </div>
        {giftCents > 0 && (
          <>
            <Row label="Gift certificate" value={`−${fmtUSD(giftCents)}`} />
            <div className="mt-1 flex justify-between border-t pt-1 font-semibold">
              <span>Due now</span>
              <span>{fmtUSD(amountDue)}</span>
            </div>
          </>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Cancellations:</span> no refunds within 24 hours of the event, but
        we're happy to credit you toward a future booking.{" "}
        <a href="/terms" target="_blank" rel="noreferrer" className="underline">
          Full terms
        </a>
        .
      </p>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <Button className="w-full" disabled={submitting || (amountDue > 0 && !cardReady)} onClick={handlePay}>
        {submitting ? "Processing…" : amountDue > 0 ? `Pay ${fmtUSD(amountDue)}` : "Complete booking"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Secure payment by Square{SQ_ENV !== "production" ? " (sandbox test mode)" : ""}.
      </p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-muted-foreground">
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}
