import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";

test("active web zone choices preserve database status without fabricating missing zones", () => {
  const source = readFileSync(new URL("../public/db.js", import.meta.url), "utf8");
  const functions = source.slice(
    source.indexOf("const STANDARD_ZONES"),
    source.indexOf("\nconst sb ="),
  );
  const result = runInNewContext(
    `${functions}\nJSON.stringify(canonicalServiceAreas([{zone:'Zone 1',active:false},{zone:'Zone 2',active:true}]))`,
  );
  assert.deepEqual(JSON.parse(result), [
    { zone: "Zone 1", active: false },
    { zone: "Zone 2", active: true },
  ]);
  assert.deepEqual(
    JSON.parse(runInNewContext(`${functions}\nJSON.stringify(canonicalServiceAreas([]))`)),
    [],
  );
});

test("Admin uses the existing live channel and refetch event without duplicate Official cache queries", async () => {
  const source = readFileSync(new URL("../public/db.js", import.meta.url), "utf8");
  const realtime = source
    .split("// ---------- realtime ----------")[1]
    .split("// ---------- write API ----------")[0];
  const subscriptions = new Map();
  let events = 0,
    channels = 0,
    status;
  const context = {
    state: { session: { user: { id: "admin" } }, role: "admin" },
    window: { location: { pathname: "/admin.html" }, addEventListener() {} },
    document: {
      addEventListener() {},
      dispatchEvent(event) {
        assert.equal(event.type, "eb:data");
        events++;
      },
    },
    CustomEvent: class {
      constructor(type) {
        this.type = type;
      }
    },
    console,
    debounce: (fn) => fn,
    loadOfficialPermissions: async () => {},
    hydrateAll: async () => {
      throw new Error("Admin should not reload Official caches");
    },
    sb: {
      channel() {
        channels++;
        return {
          on(kind, config, callback) {
            subscriptions.set(config.table, callback);
            return this;
          },
          subscribe(callback) {
            status = callback;
            return this;
          },
        };
      },
    },
  };
  runInNewContext(`${realtime}\nsubscribeRealtime();subscribeRealtime();`, context);
  assert.equal(channels, 1);
  assert.ok(subscriptions.has("service_areas"));
  status("SUBSCRIBED");
  for (let i = 0; i < 12; i++) await Promise.resolve();
  assert.equal(events, 1);
  subscriptions.get("service_areas")({ new: { active: true, zone: "Untrusted payload" } });
  for (let i = 0; i < 12; i++) await Promise.resolve();
  assert.equal(events, 2);
  assert.match(
    source,
    /if \(!onSignin && \(state.role === 'admin' \|\| state.role === 'official'\)\)/,
  );
});
