/**
 * Facebook and Instagram ads, straight from Meta. The META_ADS_LOGIN secret is
 * { token, account_id, limits, approver }, saved by scripts/connect-meta-ads.mjs.
 * `limits` ({ campaign, month }, in cents) and `approver` (the one person who may
 * approve changes, by sign-in email) are typed in by a person there, so nobody can
 * change them from a chat. Without both, nothing here can change an ad.
 */
import { HttpError } from "../staff/http.js";

const API = "https://graph.facebook.com/v27.0";
const BUSY = new Set([4, 17, 32, 613]);

function readLogin(env) {
  if (!env.META_ADS_LOGIN) throw new HttpError(503, "not_set_up", "Meta ads aren't connected yet. Nick needs to run the Meta ads helper (docs/assistant-connector.md).");
  try {
    const login = JSON.parse(env.META_ADS_LOGIN);
    if (login.token && /^\d+$/.test(login.account_id)) return login;
  } catch { /* handled below */ }
  throw new HttpError(503, "ads_login", "The Meta ads key was saved incorrectly. Nick needs to run the Meta ads helper again.");
}

async function call(login, path, init) {
  const res = await fetch(`${API}/${path}`, { ...init, headers: { ...init?.headers, authorization: `Bearer ${login.token}` } });
  const data = await res.json().catch(() => ({}));
  if (res.ok && !data.error) return data;
  const code = data.error?.code;
  console.error("meta ads failed", res.status, code, data.error?.error_subcode);
  if (code === 190) throw new HttpError(503, "ads_signin", "Meta no longer accepts the ads key. Nick needs to make a new one and run the Meta ads helper again.");
  if (code === 10 || (code >= 200 && code < 300)) throw new HttpError(503, "ads_access", `Meta knows the key, but it isn't allowed to ${init ? "change" : "see"} this ad account. Check what the system user is allowed to do with it.`);
  if (BUSY.has(code) || (code >= 80000 && code <= 80014)) throw new HttpError(503, "ads_busy", "Meta has had too many requests. Try again in an hour.");
  if (init && data.error?.error_user_msg) throw new HttpError(400, "ads_refused", `Meta refused the change: ${String(data.error.error_user_msg).slice(0, 300)}`);
  throw new HttpError(502, "ads_down", init ? "Meta didn't confirm the change. Check the ad before trying again." : "Meta didn't answer properly just now. Try again shortly.");
}

/** GET something about the ad account: "" for the account itself, or "/insights", "/campaigns". */
export async function readAds(env, path, params) {
  const login = readLogin(env);
  return call(login, `act_${login.account_id}${path}?${new URLSearchParams(params)}`);
}

/** The spending limits for showing, or null when this is view-only. */
export const shownLimits = (env) => { try { return adLimits(env); } catch { return null; } };

/** The spending limits, in cents. Throws when changes aren't allowed. */
export function adLimits(env) {
  const { limits, approver } = readLogin(env);
  if (limits?.campaign > 0 && limits?.month > 0 && approver) return limits;
  throw new HttpError(403, "ads_view_only", "This is set up to view ads only. To allow changes, Nick runs the Meta ads helper with a key that can manage ads, and sets spending limits.");
}

/** Only the person named when ads were connected can preview or approve a change. */
export function requireAdApprover(env, staff) {
  adLimits(env);
  if (String(staff.email ?? "").trim().toLowerCase() !== readLogin(env).approver) throw new HttpError(403, "not_approver", "Only Sarah can change ads, signed in as herself. Nothing was changed. Offer to write her a message with the campaign, amount and dates. For something urgent, she can pause ads in Ads Manager.");
}

/** Change one campaign or ad set. Callers must have checked adLimits and had a yes. */
export async function changeAd(env, id, fields) {
  adLimits(env);
  if (!/^\d+$/.test(id)) throw new HttpError(400, "bad_ad", "That isn't an ad campaign.");
  return call(readLogin(env), id, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() });
}
