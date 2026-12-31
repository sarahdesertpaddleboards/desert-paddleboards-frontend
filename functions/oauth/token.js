/** POST /oauth/token — swap a one-time code for tokens, or refresh them. */
import { OAuthError, exchangeCode, refreshGrant } from "../../server/assistant/oauth.js";
import { errorResponse, json } from "../../server/staff/http.js";

export async function onRequestPost({ env, request }) {
  try {
    const form = new URLSearchParams(await request.text());
    const get = (k) => form.get(k) ?? undefined;
    const type = get("grant_type");
    if (type === "authorization_code") {
      return json(
        200,
        await exchangeCode(env.STAFF_DB, {
          code: get("code"),
          clientId: get("client_id"),
          redirectUri: get("redirect_uri"),
          verifier: get("code_verifier"),
          resource: get("resource"),
        }),
      );
    }
    if (type === "refresh_token") {
      return json(200, await refreshGrant(env.STAFF_DB, { refreshToken: get("refresh_token"), clientId: get("client_id") }));
    }
    throw new OAuthError(400, "unsupported_grant_type", "Use authorization_code or refresh_token.");
  } catch (err) {
    return err instanceof OAuthError ? err.toResponse() : errorResponse(err);
  }
}
