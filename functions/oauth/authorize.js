/**
 * /oauth/authorize — the page Sarah or Shellie sees when connecting their
 * assistant: sign in with the usual staff email link, then Allow or Not now.
 */
import { SCOPE, createCode, loadClient, redirectMatches, resourceUrl } from "../../server/assistant/oauth.js";
import { page } from "../../server/assistant/authorize-page.js";
import { getSessionStaff } from "../../server/staff/auth.js";

/** Check the app's request. Returns { fail } to show, { back } to redirect with an error, or the details. */
async function readRequest(env, params, origin) {
  const client = await loadClient(env.STAFF_DB, params.get("client_id"));
  if (!client) return { fail: "We don't recognise the app that sent you here. Remove the connector and add it again." };
  const redirectUri = params.get("redirect_uri") ?? "";
  if (!redirectMatches(client.redirectUris, redirectUri)) return { fail: "This app isn't allowed to connect." };

  const back = (fields) => {
    const url = new URL(redirectUri);
    for (const [k, v] of Object.entries(fields)) url.searchParams.set(k, v);
    if (params.get("state")) url.searchParams.set("state", params.get("state"));
    url.searchParams.set("iss", origin);
    return new Response(null, { status: 302, headers: { location: url.toString(), "cache-control": "no-store" } });
  };
  if (params.get("response_type") !== "code") return { response: back({ error: "unsupported_response_type" }) };
  const codeChallenge = params.get("code_challenge") ?? "";
  if (params.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
    return { response: back({ error: "invalid_request", error_description: "PKCE with S256 is required" }) };
  }
  const resource = (params.get("resource") || resourceUrl(origin)).replace(/\/$/, "");
  if (resource !== resourceUrl(origin)) return { response: back({ error: "invalid_target" }) };
  return { client, redirectUri, codeChallenge, resource, back, scope: SCOPE };
}

export async function onRequestGet({ env, request }) {
  const url = new URL(request.url);
  const req = await readRequest(env, url.searchParams, url.origin);
  if (req.fail) return page({ kind: "error", message: req.fail }, 400);
  if (req.response) return req.response;
  const staff = await getSessionStaff(env.STAFF_DB, request);
  if (!staff) return page({ kind: "login", clientName: req.client.name });
  if (staff.role !== "admin" || staff.status !== "active") {
    return page({ kind: "error", message: "Only admins can connect an assistant. Ask Sarah to make you an admin first." }, 403);
  }
  return page({
    kind: "consent",
    clientName: req.client.name,
    staffName: staff.name || staff.email,
    returnHost: new URL(req.redirectUri).hostname,
    query: url.search,
  });
}

export async function onRequestPost({ env, request }) {
  const url = new URL(request.url);
  // Only our own page may press the button (the session cookie is also SameSite=Lax).
  if (request.headers.get("origin") !== url.origin) return page({ kind: "error", message: "Please try connecting again." }, 403);
  const req = await readRequest(env, url.searchParams, url.origin);
  if (req.fail) return page({ kind: "error", message: req.fail }, 400);
  if (req.response) return req.response;
  const staff = await getSessionStaff(env.STAFF_DB, request);
  if (!staff || staff.role !== "admin" || staff.status !== "active") {
    return page({ kind: "error", message: "Please sign in as an admin and try again." }, 403);
  }
  const form = new URLSearchParams(await request.text());
  if (form.get("decision") !== "allow") return req.back({ error: "access_denied" });
  const code = await createCode(env.STAFF_DB, { ...req, staffId: staff.id });
  return req.back({ code });
}
