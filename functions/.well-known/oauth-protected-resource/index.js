/** /.well-known/oauth-protected-resource — tells AI apps where to sign in for /mcp. */
import { protectedResourceMetadata } from "../../../server/assistant/oauth.js";
import { json } from "../../../server/staff/http.js";

export const onRequestGet = ({ request }) => json(200, protectedResourceMetadata(new URL(request.url).origin));
