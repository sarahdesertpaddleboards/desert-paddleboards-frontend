/**
 * Google Analytics, read-only. A Google "service account" (a robot login that
 * can only view this one property) signs in with a key kept in the
 * GA4_SERVICE_ACCOUNT secret: the whole JSON file Google gives you.
 */
import { HttpError } from "../staff/http.js";

const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const encoder = new TextEncoder();
const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const b64json = (value) => b64url(encoder.encode(JSON.stringify(value)));

let cached = null; // { email, token, until }: saves a sign-in when the same worker is reused.
export const forgetToken = () => { cached = null; };

export const analyticsConfigured = (env) => Boolean(env.GA4_SERVICE_ACCOUNT && env.GA4_PROPERTY_ID);

function readKey(env) {
  try {
    const key = JSON.parse(env.GA4_SERVICE_ACCOUNT);
    if (key.client_email && key.private_key) return key;
  } catch { /* handled below */ }
  throw new HttpError(503, "analytics_key", "The Google Analytics key was saved incorrectly. Nick needs to save the whole JSON file again.");
}

async function accessToken(env) {
  const key = readKey(env);
  if (cached?.email === key.client_email && cached.until > Date.now()) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64json({ alg: "RS256", typ: "JWT" })}.${b64json({ iss: key.client_email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  let signature;
  try {
    const der = Uint8Array.from(atob(key.private_key.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0));
    const signer = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", signer, encoder.encode(unsigned));
  } catch {
    throw new HttpError(503, "analytics_key", "The Google Analytics key was saved incorrectly. Nick needs to save the whole JSON file again.");
  }
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64url(signature)}` }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    console.error("ga4 sign-in failed", res.status, data.error);
    throw new HttpError(503, "analytics_signin", "Google refused the Analytics key. It may have been deleted. Nick needs to make a new one.");
  }
  cached = { email: key.client_email, token: data.access_token, until: Date.now() + (Number(data.expires_in) - 120) * 1000 };
  return cached.token;
}

/** Up to 5 reports in one request. Rows come back as { dimension: value, metric: number }. */
export async function runReports(env, requests) {
  if (!analyticsConfigured(env)) throw new HttpError(503, "not_set_up", "Google Analytics isn't connected yet. Nick needs to add the key (docs/assistant-connector.md).");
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
    if (res.status === 403) throw new HttpError(503, "analytics_access", "Google knows the key, but it can't see this Analytics property. Add the service account's email as a Viewer in Analytics.");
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
