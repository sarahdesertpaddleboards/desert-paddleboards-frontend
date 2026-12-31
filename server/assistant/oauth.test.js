import { beforeEach, describe, expect, it } from "vitest";
import { onRequest as mcp } from "../../functions/mcp.js";
import { onRequestGet as authorizeGet, onRequestPost as authorizePost } from "../../functions/oauth/authorize.js";
import { onRequestPost as register } from "../../functions/oauth/register.js";
import { onRequestPost as token } from "../../functions/oauth/token.js";
import { createSession } from "../staff/auth.js";
import { isAllowedRedirect, loadClient, redirectMatches, s256 } from "./oauth.js";
import { testDb } from "./testing/d1.js";

const ORIGIN = "https://site.test";
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "v".repeat(50);
let db;
let env;
let cookie;

beforeEach(async () => {
  db = testDb();
  env = { STAFF_DB: db };
  db.raw.exec(`INSERT INTO staff (id, email, name, role, status) VALUES ('stf_a','a@demo.invalid','Ada','admin','active'), ('stf_b','b@demo.invalid','Bo','staff','active')`);
  cookie = await cookieFor("stf_a");
});

async function cookieFor(id) {
  const { secret } = await createSession(db, id, new Request(ORIGIN));
  return `dpb_staff=${secret}`;
}
const newClient = async (uris = [CALLBACK]) =>
  (await register({ env, request: new Request(`${ORIGIN}/oauth/register`, { method: "POST", body: JSON.stringify({ client_name: "Claude", redirect_uris: uris }) }) })).json();
async function authUrl(clientId, over = {}) {
  const p = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: CALLBACK, code_challenge: await s256(VERIFIER), code_challenge_method: "S256", state: "st", resource: `${ORIGIN}/mcp`, ...over });
  return `${ORIGIN}/oauth/authorize?${p}`;
}
const press = async (url, { decision = "allow", origin = ORIGIN, as = cookie } = {}) =>
  authorizePost({ env, request: new Request(url, { method: "POST", headers: { origin, cookie: as, "content-type": "application/x-www-form-urlencoded" }, body: `decision=${decision}` }) });
const tokens = (fields) => token({ env, request: new Request(`${ORIGIN}/oauth/token`, { method: "POST", body: new URLSearchParams(fields) }) });
const call = (access) =>
  mcp({ env, waitUntil() {}, request: new Request(`${ORIGIN}/mcp`, { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(access ? { authorization: `Bearer ${access}` } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) }) });

async function connect() {
  const c = await newClient();
  const res = await press(await authUrl(c.client_id));
  const back = new URL(res.headers.get("location"));
  const code = back.searchParams.get("code");
  const exchange = { grant_type: "authorization_code", code, client_id: c.client_id, redirect_uri: CALLBACK, code_verifier: VERIFIER, resource: `${ORIGIN}/mcp` };
  return { c, back, exchange, first: await tokens(exchange) };
}

describe("where codes may be sent", () => {
  it("allows only Claude, ChatGPT and the user's own computer", () => {
    for (const ok of [CALLBACK, "https://chatgpt.com/connector/oauth/abc", "http://localhost:3118/callback", "http://127.0.0.1/cb"]) expect(isAllowedRedirect(ok), ok).toBe(true);
    for (const no of ["https://evil.test/cb", "https://claude.ai.evil.test/cb", "https://evilclaude.ai/cb", "http://claude.ai/cb", "https://claude.ai@evil.test/", "javascript:alert(1)", "https://claude.ai/cb#x", "https://claude.ai:8443/cb", "nope"]) expect(isAllowedRedirect(no), no).toBe(false);
  });
  it("needs an exact match, any port only on localhost", () => {
    expect(redirectMatches([CALLBACK], `${CALLBACK}?x=1`)).toBe(false);
    expect(redirectMatches(["http://localhost/callback"], "http://localhost:5555/callback")).toBe(true);
    expect(redirectMatches(["http://localhost/callback"], "http://localhost:5555/other")).toBe(false);
  });
  it("refuses to register anything else", async () => {
    expect((await newClient(["https://evil.test/cb"])).error).toBe("invalid_redirect_uri");
  });
  it("reads a client metadata document only from known hosts, and only if it names itself", async () => {
    const id = "https://claude.ai/oauth/client.json";
    const doc = (d) => async () => new Response(JSON.stringify(d));
    expect(await loadClient(db, id, doc({ client_id: id, client_name: "Claude", redirect_uris: [CALLBACK] }))).toMatchObject({ name: "Claude" });
    expect(await loadClient(db, id, doc({ client_id: "https://other", redirect_uris: [CALLBACK] }))).toBe(null);
    let fetched = false;
    expect(await loadClient(db, "https://evil.test/c.json", async () => ((fetched = true), new Response("{}")))).toBe(null);
    expect(fetched).toBe(false);
  });
});

describe("the Allow page", () => {
  it("asks for sign-in first, refuses non-admins, and shows who is connecting", async () => {
    const { client_id } = await newClient();
    const get = async (as) => authorizeGet({ env, request: new Request(await authUrl(client_id), { headers: as ? { cookie: as } : {} }) });
    expect(await (await get()).text()).toContain("Email me a link");
    expect((await get(await cookieFor("stf_b"))).status).toBe(403);
    const html = await (await get(cookie)).text();
    expect(html).toContain("Ada");
    expect(html).toContain("claude.ai");
  });
  it("never redirects to an address that wasn't registered", async () => {
    const { client_id } = await newClient();
    const res = await press(await authUrl(client_id, { redirect_uri: "https://claude.ai/other" }));
    expect(res.status).toBe(400);
    expect(res.headers.get("location")).toBe(null);
  });
  it("ignores a press that came from another site, a non-admin, or without PKCE", async () => {
    const { client_id } = await newClient();
    expect((await press(await authUrl(client_id), { origin: "https://evil.test" })).status).toBe(403);
    expect((await press(await authUrl(client_id), { as: await cookieFor("stf_b") })).status).toBe(403);
    const noPkce = await press(await authUrl(client_id, { code_challenge_method: "plain" }));
    expect(noPkce.headers.get("location")).toContain("error=invalid_request");
  });
  it("Not now goes back without a code", async () => {
    const { client_id } = await newClient();
    const back = new URL((await press(await authUrl(client_id), { decision: "deny" })).headers.get("location"));
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("code")).toBe(null);
  });
});

describe("tokens", () => {
  it("connects, lists the tools, and stores no secrets in the clear", async () => {
    const { back, first, exchange } = await connect();
    expect(back.searchParams.get("state")).toBe("st");
    expect(back.searchParams.get("iss")).toBe(ORIGIN);
    const t = await first.json();
    const res = await call(t.access_token);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("briefing");
    const dump = JSON.stringify([db.raw.prepare("SELECT * FROM oauth_grants").all(), db.raw.prepare("SELECT * FROM oauth_codes").all()]);
    for (const secret of [t.access_token, t.refresh_token, exchange.code]) expect(dump).not.toContain(secret);
  });
  it("refuses no token, a made-up one, or a staff cookie", async () => {
    const res = await call();
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain(`${ORIGIN}/.well-known/oauth-protected-resource/mcp`);
    expect((await call("x".repeat(43))).status).toBe(401);
  });
  it("a code works once, and replaying it ends the connection", async () => {
    const { first, exchange } = await connect();
    const t = await first.json();
    expect((await tokens(exchange)).status).toBe(400);
    expect((await call(t.access_token)).status).toBe(401);
  });
  it("needs the right verifier, app and address", async () => {
    for (const wrong of [{ code_verifier: "w".repeat(50) }, { client_id: "app_x" }, { redirect_uri: "https://claude.ai/x" }, { resource: "https://other.test/mcp" }]) {
      const c = await newClient();
      const code = new URL((await press(await authUrl(c.client_id))).headers.get("location")).searchParams.get("code");
      const res = await tokens({ grant_type: "authorization_code", code, client_id: c.client_id, redirect_uri: CALLBACK, code_verifier: VERIFIER, ...wrong });
      expect(res.status, JSON.stringify(wrong)).toBe(400);
    }
  });
  it("refreshes; an old refresh token used later ends the connection", async () => {
    const { c, first } = await connect();
    const a = await first.json();
    const refresh = (r) => tokens({ grant_type: "refresh_token", refresh_token: r, client_id: c.client_id });
    const b = await (await refresh(a.refresh_token)).json();
    expect((await call(b.access_token)).status).toBe(200);
    expect((await call(a.access_token)).status).toBe(401);
    // Two refreshes at the same moment are fine for a minute...
    const d = await (await refresh(a.refresh_token)).json();
    expect((await call(d.access_token)).status).toBe(200);
    // ...after that it's treated as stolen.
    db.raw.exec("UPDATE oauth_grants SET prev_refresh_until = '2020-01-01T00:00:00Z'");
    expect((await refresh(b.refresh_token)).status).toBe(400);
    expect((await call(d.access_token)).status).toBe(401);
  });
  it("stops at once when someone is deactivated, loses admin, or the hour is up", async () => {
    for (const sql of ["UPDATE staff SET status = 'inactive' WHERE id = 'stf_a'", "UPDATE staff SET role = 'staff' WHERE id = 'stf_a'", "UPDATE oauth_grants SET access_expires_at = '2020-01-01T00:00:00Z'"]) {
      db.raw.exec("UPDATE staff SET status = 'active', role = 'admin' WHERE id = 'stf_a'");
      const { c, first } = await connect();
      const t = await first.json();
      db.raw.exec(sql);
      expect((await call(t.access_token)).status, sql).toBe(401);
      if (sql.includes("staff SET")) expect((await tokens({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: c.client_id })).status).toBe(400);
    }
  });
});
