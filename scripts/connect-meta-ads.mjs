/**
 * Connects Facebook and Instagram ads to the assistant connector
 * (docs/assistant-connector.md). Run by a person, once: asks for the key made
 * in Meta Business settings, the spending limits and who approves, refuses a key that can do
 * anything beyond ads, checks it works, and saves it all as a Cloudflare secret.
 * Never shows the key. Run it again to change the limits or the approver.
 *
 *   node scripts/connect-meta-ads.mjs
 */
import { spawnSync } from "node:child_process";

const API = "https://graph.facebook.com/v27.0";
const MAY_HAVE = new Set(["ads_read", "ads_management", "read_insights", "public_profile"]);
const stop = (message) => { console.error(`\nStopped: ${message}`); process.exit(1); };

/** Read one line. `hide` keeps it off the screen. */
function ask(prompt, { hide = false } = {}) {
  process.stdout.write(prompt);
  const { stdin } = process;
  if (hide && stdin.isTTY) stdin.setRawMode(true);
  return new Promise((resolve) => {
    let typed = "";
    const done = () => {
      stdin.off("data", read).off("end", done);
      stdin.pause();
      if (hide && stdin.isTTY) stdin.setRawMode(false);
      if (hide) process.stdout.write("\n");
      resolve(typed.replace(/\u001b\[20[01]~/g, "").trim()); // terminals wrap pasted text in these
    };
    const read = (chunk) => {
      typed += chunk.toString("utf8");
      if (typed.includes("\u0003")) stop("cancelled. Nothing was saved.");
      if (/[\r\n]/.test(typed)) done();
    };
    stdin.on("data", read).on("end", done);
    stdin.resume();
  });
}

const token = await ask("Paste the key from Meta and press Enter (it won't show): ", { hide: true });
if (!/^[A-Za-z0-9_-]{50,}$/.test(token)) stop("that doesn't look like a Meta key. Copy the whole thing and run this again. Nothing was saved.");

const get = async (path, params = {}) => {
  const res = await fetch(`${API}${path}?${new URLSearchParams(params)}`, { headers: { authorization: `Bearer ${token}` } });
  const data = await res.json().catch(() => ({}));
  return res.ok && !data.error ? data : { failed: data.error?.code ?? res.status };
};

const allowed = await get("/me/permissions");
if (allowed.failed === 190) stop("Meta says this key isn't valid. Make a new one. Nothing was saved.");
if (allowed.failed || !Array.isArray(allowed.data)) stop(`Meta didn't say what this key can do (${allowed.failed ?? "no answer"}), so it can't be confirmed as safe. Nothing was saved.`);
const scopes = allowed.data.filter((p) => p.status === "granted").map((p) => p.permission);
const extra = scopes.filter((s) => !MAY_HAVE.has(s));
if (extra.length) stop(`this key can do more than ads (${extra.join(", ")}). Make a new one with only ads_read and ads_management ticked. Nothing was saved.`);
if (!scopes.includes("ads_read")) stop("this key can't see ad results. Make a new one with ads_read ticked. Nothing was saved.");

const accounts = await get("/me/adaccounts", { fields: "account_id,name", limit: "10" });
if (accounts.failed) stop(`Meta wouldn't list the ad accounts (${accounts.failed}). Nothing was saved.`);
if (!accounts.data?.length) stop("this key can't see any ad account. Assign the Desert Paddleboards ad account to the system user, then run this again. Nothing was saved.");
if (accounts.data.length > 1) stop(`this key can see ${accounts.data.length} ad accounts (${accounts.data.map((a) => a.name).join(", ")}). Leave only the Desert Paddleboards one assigned to the system user, then run this again. Nothing was saved.`);
const [account] = accounts.data;
const recent = await get(`/act_${account.account_id}/insights`, { fields: "spend", date_preset: "last_30d" });
if (recent.failed) stop(`Meta wouldn't show the ad results (${recent.failed}). Nothing was saved.`);
console.log(`\nIt works: "${account.name}" spent ${recent.data?.[0]?.spend ?? "0"} in the last 30 days.`);

let limits;
let approver;
if (scopes.includes("ads_management")) {
  const dollars = async (question) => {
    const typed = (await ask(question)).replace(/^\$/, "");
    if (!/^\d{1,5}$/.test(typed) || Number(typed) < 1) stop("type a whole number of dollars, like 100. Nothing was saved.");
    return Number(typed);
  };
  console.log("\nThis key can change ads, so set the limits Claude can't go past.");
  const campaign = await dollars("Most that one campaign may spend, in dollars: ");
  const month = await dollars("Most that all ads together may spend in a month, in dollars: ");
  if (month < campaign) stop("the monthly limit is smaller than the limit for one campaign. Nothing was saved.");
  approver = (await ask("Email Sarah signs in to the staff area with (only she can approve ad changes): ")).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(approver)) stop("that isn't an email address. Nothing was saved.");
  const sure = await ask(`\nLimits: $${campaign} for one campaign, $${month} a month for all ads. Only ${approver} can approve changes. Type yes to save: `);
  if (sure.toLowerCase() !== "yes") stop("nothing was saved.");
  limits = { campaign: campaign * 100, month: month * 100 };
} else {
  console.log("This key can only view ads, so Claude won't be able to change them.");
}
console.log("\nSaving it in Cloudflare...\n");

const saved = spawnSync("pnpm", ["-s", "cf", "pages", "secret", "put", "META_ADS_LOGIN", "--project-name", "desert-paddleboards"], {
  input: JSON.stringify({ token, account_id: account.account_id, limits, approver }),
  stdio: ["pipe", "inherit", "inherit"],
});
if (saved.status !== 0) stop("Cloudflare didn't save it. Run this again from the desert-paddleboards-frontend folder.");
console.log('\nDone. Tell Claude "Meta key saved".');
process.exit(0);
