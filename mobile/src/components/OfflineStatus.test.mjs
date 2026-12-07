import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("Resident and Collector show only an on-demand saved-actions entry in Profile", () => {
  for (const role of ["resident", "collector"]) {
    const source = readFileSync(new URL(`../app/${role}/index.tsx`, import.meta.url), "utf8");
    assert.match(source, /screen === "profile" && <OfflineStatus compact \/>/);
    assert.doesNotMatch(source, /<OfflineStatus\s*\/>/);
    assert.match(source, /useSupabaseSync\(/);
    assert.match(source, /loadSavedData\(/);
  }
});

test("compact status hides routine connection text but preserves queue controls", () => {
  const source = readFileSync(new URL("OfflineStatus.tsx", import.meta.url), "utf8");
  assert.match(
    source,
    /compact \? !open && !actions.length : !offline && !actions.length && !open/,
  );
  const compactBranch = source.split("{compact ? (")[1].split(") : (")[0];
  assert.match(compactBranch, /Saved actions/);
  assert.doesNotMatch(compactBranch, /Offline|Checking connection|awaiting sync|Connect \/ sync/);
  assert.match(source, /<Modal visible=\{open\}/);
  assert.match(source, /retryActions\(user.id\)/);
  assert.match(source, /discardSavedAction\(action.userId, action.id\)/);
});
