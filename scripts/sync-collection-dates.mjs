import fs from "node:fs";
import ts from "typescript";
const source = fs.readFileSync(
  new URL("../mobile/src/shared/recurrence.ts", import.meta.url),
  "utf8",
);
const output = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
fs.writeFileSync(
  new URL("../public/collection-dates.js", import.meta.url),
  `// Generated from mobile/src/shared/recurrence.ts; run npm run sync:schedules.\n(function(root) { const exports = {};\n${output}\nroot.EBCollectionDates = exports;\n})(typeof window === "undefined" ? globalThis : window);\n`,
);
const declaration = fs.readFileSync(
  new URL("../mobile/src/shared/wasteDeclaration.ts", import.meta.url),
  "utf8",
);
const declarationOutput = ts.transpileModule(declaration, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
fs.writeFileSync(
  new URL("../public/waste-declarations.js", import.meta.url),
  `// Generated from mobile/src/shared/wasteDeclaration.ts; run npm run sync:schedules.\n(function(root) { const exports = {};\n${declarationOutput}\nroot.EBWasteDeclarations = exports;\n})(typeof window === "undefined" ? globalThis : window);\n`,
);
