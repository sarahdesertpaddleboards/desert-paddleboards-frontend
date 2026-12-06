import { useEffect } from "react";
import { useRouteError } from "react-router-dom";

/**
 * Shown instead of react-router's raw "Unexpected Application Error!".
 *
 * After a deploy, a tab that was opened earlier still holds the old page. Its
 * first click to another page asks for files from the old build (the SSG data
 * manifest, code chunks) that no longer exist; the server answers with HTML,
 * which surfaces as `Unexpected token '<' ... is not valid JSON` or a failed
 * module import. Reloading picks up the new build, so we do that once.
 */
const STALE_BUILD = /Unexpected token '<'|is not valid JSON|dynamically imported module|Importing a module script failed|Loading chunk/i;
const RELOAD_KEY = "dpb-stale-reload-at";

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "";
}

export default function RouteError() {
  const error = useRouteError();
  const stale = STALE_BUILD.test(errorMessage(error));

  useEffect(() => {
    if (!stale) return;
    try {
      const last = Number(window.sessionStorage.getItem(RELOAD_KEY) || 0);
      if (Date.now() - last < 30_000) return; // already tried; don't loop
      window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    } catch {
      // storage blocked: still reload once (no loop guard, but no storage either)
    }
    window.location.reload();
  }, [stale]);

  return (
    <div style={{ maxWidth: 480, margin: "15vh auto", padding: "0 16px", fontFamily: "system-ui, sans-serif", textAlign: "center" }}>
      <h1 style={{ fontSize: 20, marginBottom: 8 }}>{stale ? "Updating to the latest version…" : "Something went wrong"}</h1>
      <p style={{ color: "#555", marginBottom: 16 }}>
        {stale ? "The site was just updated. One moment." : "Please reload the page. If it keeps happening, let us know."}
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        style={{ padding: "8px 16px", borderRadius: 8, border: "1px solid #1f3a4d", background: "#1f3a4d", color: "#fff", cursor: "pointer" }}
      >
        Reload
      </button>
    </div>
  );
}
