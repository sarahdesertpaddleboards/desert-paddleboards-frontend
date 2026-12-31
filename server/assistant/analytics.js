/**
 * Google Analytics, read-only. Someone who can see the property approved
 * view-only access once (scripts/connect-analytics.mjs). That approval is kept
 * in the GOOGLE_ANALYTICS_LOGIN secret as { client_id, client_secret, refresh_token }.
 * Service account keys are blocked by the organisation's Google policy; leave it on.
 */
import { HttpError } from "../staff/http.js";

const TOKEN_URL = "https://oauth2.googleapis.com/token";

let cached = null; // { login, token, until }: saves a sign-in when the same worker is reused.
export const forgetToken = () => { cached = null; };

export const analyticsConfigured = (env) => Boolean(env.GOOGLE_ANALYTICS_LOGIN && env.GA4_PROPERTY_ID);

function readLogin(env) {
  try {
    const login = JSON.parse(env.GOOGLE_ANALYTICS_LOGIN);
    if (login.client_id && login.client_secret && login.refresh_token) return login;
  } catch { /* handled below */ }
  throw new HttpError(503, "analytics_login", "The Google Analytics approval was saved incorrectly. Nick needs to run the Analytics helper again.");
}

async function accessToken(env) {
  const login = readLogin(env);
  if (cached?.login === login.refresh_token && cached.until > Date.now()) return cached.token;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", client_id: login.client_id, client_secret: login.client_secret, refresh_token: login.refresh_token }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    console.error("ga4 sign-in failed", res.status, data.error);
    if (res.status >= 500 || res.status === 429) throw new HttpError(502, "analytics_down", "Google didn't answer properly just now. Try again shortly.");
    throw new HttpError(503, "analytics_signin", "Google no longer accepts the Analytics approval. Nick needs to run the Analytics helper again.");
  }
  cached = { login: login.refresh_token, token: data.access_token, until: Date.now() + (Number(data.expires_in) - 120) * 1000 };
  return cached.token;
}

/** Up to 5 reports in one request. Rows come back as { dimension: value, metric: number }. */
export async function runReports(env, requests) {
  if (!analyticsConfigured(env)) throw new HttpError(503, "not_set_up", "Google Analytics isn't connected yet. Nick needs to run the Analytics helper (docs/assistant-connector.md).");
  const token = await accessToken(env);
  const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(env.GA4_PROPERTY_ID)}:batchRunReports`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ requests }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = data.error?.details?.find((d) => d.reason)?.reason;
    console.error("ga4 report failed", res.status, data.error?.status, reason);
    if (reason === "SERVICE_DISABLED") throw new HttpError(503, "analytics_api_off", "The Google Analytics Data API isn't switched on in Google Cloud yet. Nick can switch it on.");
    if (res.status === 403) throw new HttpError(503, "analytics_access", "The Google login that approved this can't see the website's Analytics. Nick needs to run the Analytics helper again with a login that can.");
    if (res.status === 429) throw new HttpError(503, "analytics_busy", "Google Analytics has had too many requests. Try again in an hour.");
    throw new HttpError(502, "analytics_down", "Google Analytics didn't answer properly just now. Try again shortly.");
  }
  return (data.reports ?? []).map((r) => ({
    currency: r.metadata?.currencyCode,
    timeZone: r.metadata?.timeZone,
    partial: Boolean(r.metadata?.subjectToThresholding || r.metadata?.dataLossFromOtherRow || r.metadata?.samplingMetadatas?.length),
    rows: (r.rows ?? []).map((row) => Object.fromEntries([
      ...(r.dimensionHeaders ?? []).map((h, i) => [h.name, row.dimensionValues[i].value]),
      ...(r.metricHeaders ?? []).map((h, i) => [h.name, Number(row.metricValues[i].value)]),
    ])),
  }));
}
