import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "../../../node_modules/typescript/lib/typescript.js";
import { validReportCoordinates } from "./reportMap.ts";

const script = ts.transpileModule(
  readFileSync(new URL("./reportMapHtml.ts", import.meta.url), "utf8"),
  {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  },
).outputText;
const context = {
  exports: {},
  require: (id) =>
    id === "./leafletAssets"
      ? { leafletScript: "", leafletStyles: "" }
      : { validReportCoordinates },
};
runInNewContext(script, context);
const { reportMapHtml, parseReportMapMessage } = context.exports;

test("replacement map keeps coordinates, movable pin and provider attribution", () => {
  const html = reportMapHtml(13.6351, 124.1638);
  assert.match(html, /13\.6351,124\.1638/);
  assert.match(html, /draggable:true/);
  assert.match(html, /map\.on\('click'/);
  assert.match(html, /OpenStreetMap/);
  assert.match(html, /https:\/\/tile\.openstreetmap\.org/);
  assert.doesNotMatch(html, /google\.com|apiKey/);
  assert.throws(() => reportMapHtml(NaN, 1), /Invalid map coordinates/);
});

test("map bridge accepts pin moves and status messages", () => {
  const pin = parseReportMapMessage('{"type":"pin","latitude":13.6,"longitude":124.1}');
  assert.equal(pin.latitude, 13.6);
  assert.equal(pin.longitude, 124.1);
  assert.equal(parseReportMapMessage('{"type":"ready"}').type, "ready");
  assert.equal(parseReportMapMessage('{"type":"error"}').type, "error");
});

test("map bridge ignores malformed, oversized and out-of-range coordinates", () => {
  for (const raw of [
    "bad json",
    "null",
    "[]",
    '{"type":"unknown"}',
    '{"type":"pin","latitude":91,"longitude":0}',
    '{"type":"pin","latitude":"13","longitude":124}',
    "x".repeat(1001),
  ]) {
    assert.equal(parseReportMapMessage(raw), null);
  }
});
