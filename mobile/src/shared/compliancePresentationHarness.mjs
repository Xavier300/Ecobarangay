import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "../../../node_modules/typescript/lib/typescript.js";
import * as date from "./complianceDate.ts";
import * as waste from "./wasteDeclaration.ts";
const exports = {};
const script = ts.transpileModule(
  readFileSync(new URL("./compliancePresentation.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
runInNewContext(script, {
  exports,
  require(name) {
    if (name === "./complianceDate") return date;
    if (name === "./wasteDeclaration") return waste;
    throw new Error(name);
  },
});
export const presentation = exports;
