/** POST /oauth/register — an AI app introduces itself (OAuth dynamic client registration). */
import { OAuthError, registerClient } from "../../server/assistant/oauth.js";
import { errorResponse, json, readJson } from "../../server/staff/http.js";

export async function onRequestPost({ env, request }) {
  try {
    return json(201, await registerClient(env.STAFF_DB, await readJson(request)));
  } catch (err) {
    return err instanceof OAuthError ? err.toResponse() : errorResponse(err);
  }
}
