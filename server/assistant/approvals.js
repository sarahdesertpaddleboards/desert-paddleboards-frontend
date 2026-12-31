/**
 * "Show it first, then do it." A tool that messages people, changes a price or
 * takes something away answers the first call with a preview and a code. Only a
 * second call with the same details and that code goes ahead, so what happens is
 * exactly what the person was shown. Codes last 15 minutes and work once.
 */
import { HttpError, newId, nowIso, plusDays, plusMinutes, randomSecret, sha256Hex } from "../staff/http.js";

const APPROVAL_MINUTES = 15;

/** JSON with sorted keys, so the same request always hashes the same. */
export function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .filter((k) => value[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

// `state` pins what the preview was based on (e.g. who would be told).
async function hashFor(args, state) {
  const { approval_code, ...rest } = args;
  return sha256Hex(stableJson({ rest, state }));
}

export async function createApproval(db, { staffId, tool, args, state }) {
  const code = randomSecret(6);
  await db.batch([
    db.prepare("DELETE FROM assistant_approvals WHERE expires_at < ?1").bind(plusDays(-1)),
    db
      .prepare("INSERT INTO assistant_approvals (code_hash, staff_id, tool, args_hash, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(await sha256Hex(`${staffId}:${code}`), staffId, tool, await hashFor(args, state), plusMinutes(APPROVAL_MINUTES)),
  ]);
  return code;
}

export async function useApproval(db, { staffId, tool, args, state }) {
  const hash = await sha256Hex(`${staffId}:${args.approval_code}`);
  const row = await db.prepare("SELECT * FROM assistant_approvals WHERE code_hash = ?1").bind(hash).first();
  const again = "Call again without approval_code for a fresh preview.";
  if (!row || row.tool !== tool) throw new HttpError(400, "bad_approval", `That approval code isn't valid. ${again}`);
  if (row.used_at) throw new HttpError(409, "used_approval", "That was already done with this code. Check the current state before trying again.");
  if (row.expires_at < nowIso()) throw new HttpError(410, "expired_approval", `That approval has expired. ${again}`);
  if (row.args_hash !== (await hashFor(args, state))) {
    throw new HttpError(409, "changed", `Something is different from what was shown and approved. ${again}`);
  }
  const res = await db
    .prepare("UPDATE assistant_approvals SET used_at = ?1 WHERE code_hash = ?2 AND used_at IS NULL")
    .bind(nowIso(), hash)
    .run();
  if (!res.meta.changes) throw new HttpError(409, "used_approval", "That was already done with this code.");
}

export async function logAction(db, { staffId, clientName, tool, summary }) {
  try {
    await db
      .prepare("INSERT INTO assistant_log (id, staff_id, client_name, tool, summary) VALUES (?1, ?2, ?3, ?4, ?5)")
      .bind(newId("act"), staffId, clientName ?? null, tool, String(summary ?? "").slice(0, 300))
      .run();
  } catch (err) {
    console.error("assistant_log insert failed", String(err));
  }
}
