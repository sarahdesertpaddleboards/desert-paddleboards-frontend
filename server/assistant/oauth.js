/**
 * Sign-in for the assistant connector: a small OAuth 2.1 authorization server
 * on top of the staff tool's existing magic-link login.
 *
 *   discovery  /.well-known/oauth-protected-resource[/mcp], /.well-known/oauth-authorization-server
 *   register   POST /oauth/register   (older apps; newer ones use a client metadata URL)
 *   authorize  /oauth/authorize       (the "Allow" page, admins only)
 *   token      POST /oauth/token      (code → tokens, refresh with rotation)
 *
 * Rules: PKCE S256 always; codes work once, for 5 minutes; tokens are stored
 * hashed; codes are only ever sent back to Claude, ChatGPT or the user's own
 * computer (REDIRECT_HOSTS), so a stranger can't register an app that collects them.
 */
import { HttpError, newId, nowIso, plusDays, plusMinutes, randomSecret, sha256Hex } from "../staff/http.js";

export const SCOPE = "admin";
const CODE_MINUTES = 5;
const ACCESS_MINUTES = 60;
const REFRESH_DAYS = 90;
const REFRESH_GRACE_MINUTES = 1;
const MAX_UNUSED_CLIENTS = 500;

const REDIRECT_HOSTS = ["claude.ai", "claude.com", "chatgpt.com"];
/** Hosts whose client metadata documents we're willing to fetch. */
const METADATA_HOSTS = [...REDIRECT_HOSTS, "openai.com", "anthropic.com"];
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];

const onHost = (hostname, list) => list.some((h) => hostname === h || hostname.endsWith(`.${h}`));

export const resourceUrl = (origin) => `${origin}/mcp`;

export function protectedResourceMetadata(origin) {
  return {
    resource: resourceUrl(origin),
    resource_name: "Desert Paddleboards",
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
  };
}

export function authorizationServerMetadata(origin) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    scopes_supported: [SCOPE],
  };
}

// ---------------------------------------------------------------------------
// Clients and where they may be sent back to

export function isAllowedRedirect(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.hash || u.username || u.password) return false;
  if (u.protocol === "http:") return LOOPBACK.includes(u.hostname);
  return u.protocol === "https:" && !u.port && onHost(u.hostname, REDIRECT_HOSTS);
}

/** Exact match, except that a program on the user's own computer may use any port. */
export function redirectMatches(registered, requested) {
  if (!isAllowedRedirect(requested)) return false;
  return registered.some((r) => {
    if (r === requested) return true;
    try {
      const a = new URL(r);
      const b = new URL(requested);
      return (
        a.protocol === "http:" && b.protocol === "http:" && LOOPBACK.includes(a.hostname) &&
        a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search
      );
    } catch {
      return false;
    }
  });
}

const cleanName = (raw) => String(raw ?? "").replace(/[^\p{L}\p{N} .,'()_-]/gu, "").trim().slice(0, 60) || "An AI app";

export async function registerClient(db, body) {
  const uris = Array.isArray(body?.redirect_uris) ? body.redirect_uris.map(String) : [];
  if (!uris.length || uris.length > 10 || uris.some((u) => u.length > 500 || !isAllowedRedirect(u))) {
    throw new OAuthError(400, "invalid_redirect_uri", "Only Claude, ChatGPT or an app on your own computer can connect.");
  }
  // Tidy up apps that registered but never connected, and cap how many can pile up.
  const unused = "id NOT IN (SELECT client_id FROM oauth_grants) AND id NOT IN (SELECT client_id FROM oauth_codes)";
  await db.prepare(`DELETE FROM oauth_clients WHERE ${unused} AND created_at < ?1`).bind(plusDays(-2)).run();
  const { c } = await db.prepare(`SELECT COUNT(*) AS c FROM oauth_clients WHERE ${unused}`).first();
  if (c >= MAX_UNUSED_CLIENTS) throw new OAuthError(429, "temporarily_unavailable", "Too many new connections. Try again later.");

  const id = newId("app");
  const name = cleanName(body.client_name);
  await db.prepare("INSERT INTO oauth_clients (id, name, redirect_uris) VALUES (?1, ?2, ?3)").bind(id, name, JSON.stringify(uris)).run();
  return {
    client_id: id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: name,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
}

/** { id, name, redirectUris } for a registered app or a metadata-document URL; null if unknown. */
export async function loadClient(db, clientId, fetcher = fetch) {
  const id = String(clientId ?? "");
  if (id.startsWith("https://")) return loadMetadataClient(id, fetcher);
  const row = await db.prepare("SELECT * FROM oauth_clients WHERE id = ?1").bind(id).first();
  return row ? { id: row.id, name: row.name, redirectUris: JSON.parse(row.redirect_uris) } : null;
}

async function loadMetadataClient(id, fetcher) {
  let url;
  try {
    url = new URL(id);
  } catch {
    return null;
  }
  if (id.length > 500 || url.port || url.hash || url.pathname === "/" || !onHost(url.hostname, METADATA_HOSTS)) return null;
  try {
    const res = await fetcher(id, { headers: { accept: "application/json" }, redirect: "manual", signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const text = await res.text();
    if (text.length > 20_000) return null;
    const doc = JSON.parse(text);
    if (doc.client_id !== id || !Array.isArray(doc.redirect_uris)) return null;
    return { id, name: cleanName(doc.client_name), redirectUris: doc.redirect_uris.map(String) };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Codes and tokens

/** An error in the shape OAuth clients expect ({ error, error_description }). */
export class OAuthError extends HttpError {
  toResponse() {
    return new Response(JSON.stringify({ error: this.code, error_description: this.message }), {
      status: this.status,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
}

export async function createCode(db, { client, staffId, redirectUri, codeChallenge, resource }) {
  const code = randomSecret(32);
  await db.batch([
    db.prepare("DELETE FROM oauth_codes WHERE expires_at < ?1").bind(plusDays(-1)),
    db
      .prepare(
        `INSERT INTO oauth_codes (code_hash, client_id, client_name, staff_id, redirect_uri, code_challenge, resource, expires_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
      )
      .bind(await sha256Hex(code), client.id, client.name, staffId, redirectUri, codeChallenge, resource, plusMinutes(CODE_MINUTES)),
  ]);
  return code;
}

export async function s256(verifier) {
  const buf = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  let s = "";
  for (const b of buf) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const badGrant = (msg) => new OAuthError(400, "invalid_grant", msg);
const tokenBody = (access, refresh) => ({
  access_token: access,
  token_type: "Bearer",
  expires_in: ACCESS_MINUTES * 60,
  refresh_token: refresh,
  scope: SCOPE,
});

export async function exchangeCode(db, { code, clientId, redirectUri, verifier, resource }) {
  const hash = await sha256Hex(String(code ?? ""));
  const row = await db.prepare("SELECT * FROM oauth_codes WHERE code_hash = ?1").bind(hash).first();
  if (!row) throw badGrant("That code isn't valid.");
  if (row.used_at) {
    // Someone replayed a code: end whatever it was exchanged for.
    await db.prepare("UPDATE oauth_grants SET revoked_at = ?1 WHERE code_hash = ?2").bind(nowIso(), hash).run();
    throw badGrant("That code has already been used.");
  }
  if (row.expires_at < nowIso()) throw badGrant("That code has expired.");
  if (row.client_id !== clientId || row.redirect_uri !== redirectUri) throw badGrant("That code was issued to a different app.");
  if (resource && resource.replace(/\/$/, "") !== row.resource) throw new OAuthError(400, "invalid_target", "Wrong resource.");
  if (!/^[A-Za-z0-9\-._~]{43,128}$/.test(String(verifier ?? "")) || (await s256(verifier)) !== row.code_challenge) {
    throw badGrant("Code verifier doesn't match.");
  }
  // Claim it atomically: two exchanges at once can't both win.
  const claim = await db.prepare("UPDATE oauth_codes SET used_at = ?1 WHERE code_hash = ?2 AND used_at IS NULL").bind(nowIso(), hash).run();
  if (!claim.meta.changes) throw badGrant("That code has already been used.");
  await requireActiveAdmin(db, row.staff_id);

  const access = randomSecret(32);
  const refresh = randomSecret(32);
  await db
    .prepare(
      `INSERT INTO oauth_grants (id, client_id, client_name, staff_id, code_hash, resource, access_hash, access_expires_at, refresh_hash, refresh_expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
    )
    .bind(
      newId("grant"), row.client_id, row.client_name, row.staff_id, hash, row.resource,
      await sha256Hex(access), plusMinutes(ACCESS_MINUTES), await sha256Hex(refresh), plusDays(REFRESH_DAYS),
    )
    .run();
  return tokenBody(access, refresh);
}

export async function refreshGrant(db, { refreshToken, clientId }) {
  const hash = await sha256Hex(String(refreshToken ?? ""));
  const now = nowIso();
  const row = await db
    .prepare("SELECT * FROM oauth_grants WHERE refresh_hash = ?1 OR prev_refresh_hash = ?1")
    .bind(hash)
    .first();
  if (!row || row.revoked_at || row.client_id !== clientId || row.refresh_expires_at < now) throw badGrant("Please connect again.");
  if (row.refresh_hash !== hash && !(row.prev_refresh_until > now)) {
    // An old refresh token turning up later means it leaked: end the connection.
    await db.prepare("UPDATE oauth_grants SET revoked_at = ?1 WHERE id = ?2").bind(now, row.id).run();
    throw badGrant("Please connect again.");
  }
  await requireActiveAdmin(db, row.staff_id);

  const access = randomSecret(32);
  const refresh = randomSecret(32);
  // The token just replaced stays good for a minute, in case two requests refresh together.
  const res = await db
    .prepare(
      `UPDATE oauth_grants SET access_hash = ?1, access_expires_at = ?2, refresh_hash = ?3, refresh_expires_at = ?4,
              prev_refresh_hash = ?5, prev_refresh_until = ?6
        WHERE id = ?7 AND refresh_hash = ?8 AND revoked_at IS NULL`,
    )
    .bind(
      await sha256Hex(access), plusMinutes(ACCESS_MINUTES), await sha256Hex(refresh), plusDays(REFRESH_DAYS),
      row.refresh_hash, plusMinutes(REFRESH_GRACE_MINUTES), row.id, row.refresh_hash,
    )
    .run();
  if (!res.meta.changes) throw badGrant("Please try again.");
  return tokenBody(access, refresh);
}

async function requireActiveAdmin(db, staffId) {
  const s = await db.prepare("SELECT role, status FROM staff WHERE id = ?1").bind(staffId).first();
  if (!s || s.role !== "admin" || s.status !== "active") throw badGrant("Only admins can connect an assistant.");
}

/** The admin behind a bearer token ({ staff, clientName, grantId }), or null. */
export async function authenticate(db, request, origin) {
  const [, token] = /^Bearer ([A-Za-z0-9_-]{20,128})$/i.exec(request.headers.get("authorization") || "") ?? [];
  if (!token) return null;
  const row = await db
    .prepare(
      `SELECT s.*, g.id AS grant_id, g.client_name, g.resource, g.last_used_at AS grant_last_used
         FROM oauth_grants g JOIN staff s ON s.id = g.staff_id
        WHERE g.access_hash = ?1 AND g.revoked_at IS NULL AND g.access_expires_at > ?2`,
    )
    .bind(await sha256Hex(token), nowIso())
    .first();
  if (!row || row.role !== "admin" || row.status !== "active" || row.resource !== resourceUrl(origin)) return null;
  if (!row.grant_last_used || Date.now() - Date.parse(row.grant_last_used) > 3_600_000) {
    await db.prepare("UPDATE oauth_grants SET last_used_at = ?1 WHERE id = ?2").bind(nowIso(), row.grant_id).run();
  }
  const { grant_id, client_name, resource, grant_last_used, ...staff } = row;
  return { staff, clientName: client_name, grantId: grant_id };
}
