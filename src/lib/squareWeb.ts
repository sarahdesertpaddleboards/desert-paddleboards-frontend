/**
 * Square Web Payments SDK loader + config. SSG-safe: everything here runs only
 * when called from an effect/handler in the browser, never at module load.
 *
 * Public build vars (not secrets):
 *   VITE_SQUARE_APP_ID       Square application id
 *   VITE_SQUARE_LOCATION_ID  location id
 *   VITE_SQUARE_ENV          "sandbox" (default) | "production"
 */
const ENV = (import.meta as unknown as { env: Record<string, string | undefined> }).env;
export const SQUARE_APP_ID = ENV.VITE_SQUARE_APP_ID;
export const SQUARE_LOCATION_ID = ENV.VITE_SQUARE_LOCATION_ID;
export const SQUARE_ENV = (ENV.VITE_SQUARE_ENV || "sandbox").toLowerCase();
export const squareConfigured = Boolean(SQUARE_APP_ID && SQUARE_LOCATION_ID);

const SDK_SRC =
  SQUARE_ENV === "production"
    ? "https://web.squarecdn.com/v1/square.js"
    : "https://sandbox.web.squarecdn.com/v1/square.js";

export type SquareCard = {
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

export function loadSquareSdk(): Promise<void> {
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

/** Mount a card field into `el`; returns the card instance (for tokenize/destroy). */
export async function mountSquareCard(el: HTMLElement): Promise<SquareCard> {
  await loadSquareSdk();
  if (!window.Square) throw new Error("Square SDK unavailable");
  const payments = window.Square.payments(SQUARE_APP_ID as string, SQUARE_LOCATION_ID as string);
  const card = await payments.card();
  await card.attach(el);
  return card;
}
