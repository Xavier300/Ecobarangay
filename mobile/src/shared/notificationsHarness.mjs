import * as recurrence from "./recurrence.ts";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "../../../node_modules/typescript/lib/typescript.js";
import * as schedule from "./schedule.ts";
import * as review from "./reportReview.ts";
import * as announcement from "./announcement.ts";
import { presentation } from "./compliancePresentationHarness.mjs";
const script = ts.transpileModule(
  readFileSync(new URL("./notifications.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
const exports = {};
runInNewContext(script, {
  exports,
  require(name) {
    if (name === "./recurrence") return recurrence;
    if (name === "./schedule") return schedule;
    if (name === "./reportReview") return review;
    if (name === "./announcement") return announcement;
    if (name === "./compliancePresentation") return presentation;
    if (name === "./noticePreferences") return {};
    throw new Error(`Unexpected import: ${name}`);
  },
});
export const noticeModule = exports;
