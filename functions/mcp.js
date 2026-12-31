/**
 * /mcp — the address Sarah and Shellie add to Claude or ChatGPT.
 * Every request needs a token from the sign-in flow (server/assistant/oauth.js).
 */
import { SCOPE, authenticate } from "../server/assistant/oauth.js";
import { mcpHandler } from "../server/assistant/server.js";
import { json } from "../server/staff/http.js";

export async function onRequest(context) {
  const { env, request } = context;
  if (!env.STAFF_DB) return json(503, { error: "not_configured" });
  const origin = new URL(request.url).origin;
  const who = await authenticate(env.STAFF_DB, request, origin);
  if (!who) {
    return json(401, { error: "invalid_token", message: "Sign in to connect." }, {
      "www-authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp", scope="${SCOPE}"`,
    });
  }
  const extra = { env, db: env.STAFF_DB, origin, staff: who.staff, clientName: who.clientName, waitUntil: (p) => context.waitUntil(p) };
  return mcpHandler.fetch(request, { authInfo: { token: "", clientId: who.grantId, scopes: [SCOPE], extra } });
}
