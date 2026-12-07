import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";

const code = readFileSync(new URL("../public/user-activity.js", import.meta.url), "utf8");
test("heartbeat stops for hidden, idle, signed-out and disabled accounts; account switches reset throttle", async () => {
  let now = Date.now();
  let calls = 0;
  let timer;
  const events = {};
  const windowEvents = {};
  const window = {
    EB: {
      state: { session: { user: { id: "one" } }, profile: { status: "Active" }, role: "admin" },
      supabase: {
        rpc: async () => {
          calls++;
        },
      },
    },
    addEventListener: (key, handler) => {
      windowEvents[key] = handler;
    },
  };
  const document = {
    visibilityState: "visible",
    addEventListener: (key, handler) => {
      events[key] = handler;
    },
  };
  class Clock extends Date {
    static now() {
      return now;
    }
  }
  runInNewContext(code, {
    window,
    document,
    navigator: { onLine: true },
    Date: Clock,
    setInterval: (fn) => {
      timer = fn;
    },
  });
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  events["eb:ready"]();
  await flush();
  assert.equal(calls, 1);
  timer();
  await flush();
  assert.equal(calls, 1);
  now += 61000;
  timer();
  await flush();
  assert.equal(calls, 2);
  document.visibilityState = "hidden";
  now += 61000;
  timer();
  await flush();
  assert.equal(calls, 2);
  document.visibilityState = "visible";
  now += 300000;
  timer();
  await flush();
  assert.equal(calls, 2);
  windowEvents.pointerdown({ isTrusted: true });
  await flush();
  assert.equal(calls, 3);
  window.EB.state.session.user.id = "two";
  timer();
  await flush();
  assert.equal(calls, 4);
  window.EB.state.profile.status = "Disabled";
  now += 61000;
  timer();
  await flush();
  assert.equal(calls, 4);
  window.EB.state.session = null;
  timer();
  await flush();
  assert.equal(calls, 4);
});
test("formatters never invent activity and show Manila timestamps", () => {
  const window = { addEventListener: () => {} };
  runInNewContext(code, {
    window,
    document: { addEventListener: () => {} },
    Date,
    setInterval: () => {},
  });
  const format = window.EBActivityTime;
  const now = Date.parse("2026-10-10T04:00:00Z");
  assert.equal(format.relative(null, now), "Not recorded yet");
  assert.equal(format.relative("invalid", now), "Not recorded yet");
  assert.equal(format.relative(new Date(now - 1000).toISOString(), now), "Just now");
  assert.equal(format.relative(new Date(now - 300000).toISOString(), now), "5 minutes ago");
  assert.equal(format.relative(new Date(now - 86400000).toISOString(), now), "Yesterday");
  assert.equal(
    format.relative(new Date(now + 3600000).toISOString(), now),
    "Timestamp unavailable",
  );
  assert.match(format.exact("2026-10-09T16:00:00Z"), /Oct 10, 2026/);
  assert.match(format.exact("2026-10-09T16:00:00Z"), /Philippine time/);
});
