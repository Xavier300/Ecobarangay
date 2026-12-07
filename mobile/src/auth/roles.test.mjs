import assert from "node:assert/strict";
import { test } from "node:test";
import { destinationForRole, trustedRole } from "./roles.ts";

test("one app routes each trusted role to its own area", () => {
  assert.equal(destinationForRole(trustedRole([{ role: "resident" }])), "/resident");
  assert.equal(destinationForRole(trustedRole([{ role: "collector" }])), "/collector");
  assert.equal(destinationForRole(trustedRole([{ role: "admin" }])), "/web-portal");
  assert.equal(destinationForRole(trustedRole([{ role: "official" }])), "/web-portal");
});
test("a changed database role changes the destination for the same account", () => {
  const userId = "same-auth-user";
  const before = { userId, role: trustedRole([{ role: "resident" }]) };
  const after = { userId, role: trustedRole([{ role: "collector" }]) };
  assert.equal(before.userId, after.userId);
  assert.equal(destinationForRole(before.role), "/resident");
  assert.equal(destinationForRole(after.role), "/collector");
});
test("missing or conflicting roles never open a dashboard", () => {
  assert.throws(() => trustedRole([]));
  assert.throws(() => trustedRole([{ role: "resident" }, { role: "collector" }]));
  assert.throws(() => trustedRole([{ role: "unknown" }]));
});
