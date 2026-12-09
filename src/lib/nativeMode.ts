import { useEffect, useState } from "react";

/**
 * Native-checkout SANDBOX flag (test/demo only).
 *
 * The native in-site booking flow is gated behind `?native`. Without it, every
 * page behaves exactly as it does on the live site. The problem with reading the
 * query string alone is that it's lost on navigation: enter the demo at
 * `/?native=1`, click through to a venue page or checkout, and the flag is gone
 * — so the seeded native dates vanish and the venue page says "not scheduled".
 *
 * So once `?native` has been seen in this tab we remember it in sessionStorage,
 * and every page that uses this hook stays in native mode for the rest of the
 * tab session. `?native=0` (or off/false) exits the sandbox again. sessionStorage
 * is per-tab and cleared when the tab closes, so it never leaks into a normal
 * visit. Client-only (guards window) so it's SSG-safe; starts false so the
 * prerender and first paint match, then the effect resolves it.
 */
const KEY = "dpb_native_demo";

export function useNativeMode(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    let stored = false;
    try {
      stored = window.sessionStorage.getItem(KEY) === "1";
    } catch {
      /* storage blocked — fall back to the URL only */
    }
    const param = new URLSearchParams(window.location.search).get("native");
    if (param !== null) {
      const enable = param !== "0" && param !== "off" && param !== "false";
      try {
        if (enable) window.sessionStorage.setItem(KEY, "1");
        else window.sessionStorage.removeItem(KEY);
      } catch {
        /* ignore */
      }
      setOn(enable);
      return;
    }
    setOn(stored);
  }, []);
  return on;
}
