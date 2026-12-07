// Manual, read-only smoke test against the configured public Data API. No sign-in or writes.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
await import("../../public/admin-activity-data.js");
const source = await readFile(new URL("../../public/db.js", import.meta.url), "utf8");
const url = source.match(/const SUPABASE_URL = '([^']+)'/)[1];
const publicKey = source.match(/const SUPABASE_KEY = '([^']+)'/)[1];
const db = createClient(url, publicKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const audit = globalThis.EBActivityData;
for (const category of ["", "accounts", "invitations", "roles", "reports", "zones"]) {
  for (const search of ["", "Maria", 'name",category.eq.User,(%', "test_\\*"]) {
    const prepared = await audit.prepare(db, { category, search, date: "today" });
    const result = await audit.query(db, prepared, { page: 1, size: 20 });
    assert.equal(result.error, null, `Data API filter parsing failed: ${result.error?.code}`);
    assert.equal(result.count, 0, "Anonymous clients must not read audit records");
    assert.deepEqual(result.data, []);
  }
}
await assert.rejects(audit.authorize(db), /Admin authorization required/);
console.log(
  "24 read-only Data API filter/RLS checks passed; anonymous Admin authorization denied.",
);
