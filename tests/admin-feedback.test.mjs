import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";

const html = await readFile(new URL("../public/admin.html", import.meta.url), "utf8");
test("dashboard feedback starts hidden and still displays errors and action confirmations", () => {
  assert.match(html, /<div id="feedback"[^>]*\bhidden><\/div>/);
  assert.equal(html.includes("Loading dashboard data..."), false);
  const feedback = { textContent: "", className: "notice", hidden: true };
  const context = vm.createContext({ feedback });
  const start = html.indexOf("  function setFeedback(");
  const end = html.indexOf("  function textCell(", start);
  assert.ok(start > 0 && end > start);
  vm.runInContext(html.slice(start, end), context);
  for (const [message, type] of [
    ["Could not load dashboard data.", "error"],
    ["Permissions updated.", "success"],
  ]) {
    context.message = message;
    context.type = type;
    vm.runInContext("setFeedback(message, type)", context);
    assert.equal(feedback.hidden, false);
    assert.equal(feedback.textContent, message);
    assert.equal(feedback.className, `notice ${type}`);
  }
  assert.equal(html.includes("Dashboard data loaded."), false);
});
