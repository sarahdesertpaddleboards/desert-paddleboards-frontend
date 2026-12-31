/** Test helper: enough of Cloudflare D1 on Node's built-in SQLite to run the real queries. */
import { readFileSync, readdirSync } from "node:fs";

const { DatabaseSync } = process.getBuiltinModule("node:sqlite");

export function testDb() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  const dir = new URL("../../../migrations/", import.meta.url);
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) raw.exec(readFileSync(new URL(f, dir), "utf8"));
  const db = {
    raw,
    queries: 0,
    prepare(sql) {
      const make = (args) => {
        const go = (kind) => {
          db.queries += 1;
          if (args.some((a) => a === undefined)) throw new Error(`D1_TYPE_ERROR: undefined bound in ${sql}`);
          // Node treats ?1 as a name, so numbered parameters are passed that way.
          const params = /\?\d/.test(sql) ? [Object.fromEntries(args.map((a, i) => [`?${i + 1}`, a]))] : args;
          return raw.prepare(sql)[kind](...params);
        };
        return {
          bind: (...a) => make(a),
          first: async () => go("get") ?? null,
          all: async () => ({ results: go("all").map((r) => ({ ...r })) }),
          run: async () => ({ meta: { changes: Number(go("run").changes) } }),
        };
      };
      return make([]);
    },
    async batch(stmts) {
      raw.exec("BEGIN");
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        raw.exec("COMMIT");
        return out;
      } catch (err) {
        raw.exec("ROLLBACK");
        throw err;
      }
    },
  };
  return db;
}
