/**
 * Website content lives in this repo as JSON (the same files Pages CMS edits).
 * The assistant changes it the same way: one commit per change, which rebuilds
 * the site in 2-3 minutes and can always be put back.
 *
 * Env: GITHUB_CONTENT_TOKEN (secret; fine-grained, this repo only, Contents
 * read/write) and CONTENT_BRANCH (var; "main" in production, a test branch on
 * the preview). Locally, GITHUB_API_URL can point at a stand-in.
 */
import { HttpError } from "../staff/http.js";

const REPO = "sarahdesertpaddleboards/desert-paddleboards-frontend";
/** Marks our commits, so "put it back" only ever undoes the assistant's own changes. */
export const COMMIT_MARK = "[assistant]";

export const SECTIONS = {
  city_classes: "src/data/city-classes.json",
  shop: "src/data/shop.json",
  videos: "src/data/videos.json",
};

export const contentConfigured = (env) => Boolean(env.GITHUB_CONTENT_TOKEN);
const branch = (env) => env.CONTENT_BRANCH || "main";

async function gh(env, path, init = {}) {
  if (!contentConfigured(env)) throw new HttpError(503, "not_configured", "Website editing isn't switched on yet. Nick needs to add the GitHub key.");
  const base = (env.STAFF_ENV === "local" && env.GITHUB_API_URL) || "https://api.github.com";
  const res = await fetch(`${base}/repos/${REPO}/${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.GITHUB_CONTENT_TOKEN}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "website-content-editor",
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
  });
  if (res.ok) return res.json();
  console.error("github", init.method ?? "GET", path.split("?")[0], res.status);
  if (res.status === 409 || res.status === 422) throw new HttpError(409, "conflict", "Someone else changed the website at the same moment. Look again and retry.");
  if (res.status === 401 || res.status === 403) throw new HttpError(502, "github_auth", "The website key has expired or lacks permission. Nick needs to renew it.");
  throw new HttpError(502, "github", "Couldn't reach the website files. Try again shortly.");
}

const decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
function encode(text) {
  let s = "";
  for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b);
  return btoa(s);
}

async function readAt(env, section, ref) {
  const f = await gh(env, `contents/${SECTIONS[section]}?ref=${encodeURIComponent(ref)}`);
  return { sha: f.sha, data: JSON.parse(decode(f.content)) };
}

export const readSection = (env, section) => readAt(env, section, branch(env));

/** Commit new contents. `sha` makes GitHub refuse if anyone changed the file since we read it. */
export async function writeSection(env, section, { data, sha, message, by }) {
  const r = await gh(env, `contents/${SECTIONS[section]}`, {
    method: "PUT",
    body: JSON.stringify({
      message: `Website: ${message} (${by}) ${COMMIT_MARK}`.slice(0, 200),
      content: encode(`${JSON.stringify(data, null, 2)}\n`),
      sha,
      branch: branch(env),
    }),
  });
  return { change: r.commit?.sha?.slice(0, 7) };
}

/** The latest change to a section and what it looked like before, if it was ours. */
export async function lastChange(env, section) {
  const [last] = await gh(env, `commits?path=${encodeURIComponent(SECTIONS[section])}&sha=${encodeURIComponent(branch(env))}&per_page=1`);
  if (!last) throw new HttpError(404, "nothing", "There's nothing to put back.");
  const message = last.commit.message.split("\n")[0];
  if (!message.endsWith(COMMIT_MARK) || !last.parents?.[0]) {
    throw new HttpError(409, "not_ours", "The latest change to this part of the website wasn't made by the assistant, so it can't be undone here. Ask Nick.");
  }
  return { sha: last.sha, message: message.replace(COMMIT_MARK, "").trim(), at: last.commit.committer.date, before: () => readAt(env, section, last.parents[0].sha) };
}
