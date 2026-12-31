/** /.well-known/oauth-authorization-server — the sign-in endpoints for AI apps. */
import { authorizationServerMetadata } from "../../server/assistant/oauth.js";
import { json } from "../../server/staff/http.js";

export const onRequestGet = ({ request }) => json(200, authorizationServerMetadata(new URL(request.url).origin));
