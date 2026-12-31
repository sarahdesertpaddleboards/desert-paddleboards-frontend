/**
 * Connects Google Analytics to the assistant connector (docs/assistant-connector.md).
 * Run by a person, once: opens Google, asks for view-only access, checks it
 * works, and saves the approval as a Cloudflare secret. Never prints a secret.
 *
 *   node scripts/connect-analytics.mjs [client_secret file]
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";

const PROJECT = "polar-cargo-499509-b6";
const PROPERTY = "386930127";
const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const stop = (message) => { console.error(`\nStopped: ${message}`); process.exit(1); };

const readClient = (path) => { try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; } };
const downloads = join(homedir(), "Downloads");
const files = process.argv[2] ? [process.argv[2]] : readdirSync(downloads).filter((f) => /^client_secret.*\.json$/.test(f)).map((f) => join(downloads, f)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
// Other Google projects' files can be in Downloads too: only ever use this project's.
const file = files.find((f) => { const c = readClient(f); return (c?.installed ?? c?.web)?.project_id === PROJECT; });
if (!file) stop(`no file for the Desert Paddleboards project in Downloads${files.length ? " (the one there belongs to another project)" : ""}. In Google Cloud, create a Desktop app client in ${PROJECT} and press Download JSON.`);
const client = readClient(file).installed;
if (!client?.client_id || !client.client_secret) stop("that client isn't a Desktop app. Create one with the type Desktop app.");

const state = randomBytes(16).toString("base64url");
const verifier = randomBytes(48).toString("base64url");
let redirect;
const code = await new Promise((resolve) => {
  const server = createServer((req, res) => {
    const q = new URL(req.url, "http://127.0.0.1").searchParams;
    if (q.get("state") !== state) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": "text/html" }).end(`<p style="font:18px system-ui;margin:3em">${q.get("code") ? "Approved. You can close this tab and go back to the terminal." : "Not approved. Go back to the terminal."}</p>`);
    server.close();
    if (!q.get("code")) stop("Google access wasn't approved. Nothing was saved.");
    resolve(q.get("code"));
  }).listen(0, "127.0.0.1", () => {
    redirect = `http://127.0.0.1:${server.address().port}`;
    const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
      client_id: client.client_id, redirect_uri: redirect, response_type: "code", scope: SCOPE, state, access_type: "offline", prompt: "consent select_account",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
    })}`;
    console.log("Opening Google. Sign in as admin@desertpaddleboards.com and press Allow.\nIf no page opens, copy this address into your browser:\n");
    console.log(url);
    spawn("open", [url], { stdio: "ignore" }).on("error", () => {});
  });
  setTimeout(() => stop("nobody approved it within 5 minutes. Run it again."), 300_000).unref();
});

const signIn = await fetch("https://oauth2.googleapis.com/token", {
  method: "POST",
  body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: client.client_id, client_secret: client.client_secret, redirect_uri: redirect, code_verifier: verifier }),
});
const token = await signIn.json().catch(() => ({}));
if (!signIn.ok || !token.refresh_token) stop(`Google didn't finish the sign-in (${token.error ?? signIn.status}). Nothing was saved.`);

const check = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${PROPERTY}:runReport`, {
  method: "POST",
  headers: { authorization: `Bearer ${token.access_token}`, "content-type": "application/json" },
  body: JSON.stringify({ dateRanges: [{ startDate: "7daysAgo", endDate: "yesterday" }], metrics: [{ name: "sessions" }] }),
});
const report = await check.json().catch(() => ({}));
if (!check.ok) {
  const reason = report.error?.details?.find((d) => d.reason)?.reason;
  if (reason === "SERVICE_DISABLED") stop("the Google Analytics Data API isn't switched on yet. Enable it, wait a minute, and run this again. Nothing was saved.");
  if (check.status === 403) stop("that Google login can't see the Desert Paddleboards Analytics. Run this again with one that can. Nothing was saved.");
  stop(`Analytics didn't answer properly (${check.status}). Nothing was saved.`);
}
console.log(`\nIt works: ${report.rows?.[0]?.metricValues?.[0]?.value ?? 0} website visits in the last 7 days. Saving it in Cloudflare...\n`);

const saved = spawnSync("pnpm", ["-s", "cf", "pages", "secret", "put", "GOOGLE_ANALYTICS_LOGIN", "--project-name", "desert-paddleboards"], {
  input: JSON.stringify({ client_id: client.client_id, client_secret: client.client_secret, refresh_token: token.refresh_token }),
  stdio: ["pipe", "inherit", "inherit"],
});
if (saved.status !== 0) stop("Cloudflare didn't save it. Run this again from the desert-paddleboards-frontend folder.");
console.log(`\nDone. Tell Claude "Analytics key saved", then delete this file:\n${file}`);
