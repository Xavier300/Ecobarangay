import fs from "node:fs";
import ts from "typescript";
import { leafletScript, leafletStyles } from "../mobile/src/shared/leafletAssets.ts";

// Reuse the exact licensed Leaflet 1.9.4 build already bundled in the mobile app.
const directory = new URL("../public/vendor/leaflet/", import.meta.url);
fs.mkdirSync(directory, { recursive: true });
fs.writeFileSync(
  new URL("leaflet.js", directory),
  leafletScript.replace(/\/\/# sourceMappingURL=.*$/m, ""),
);
fs.writeFileSync(new URL("leaflet.css", directory), leafletStyles);
fs.copyFileSync(
  new URL("../mobile/assets/licenses/leaflet.txt", import.meta.url),
  new URL("LICENSE.txt", directory),
);
const output = ts.transpileModule(
  fs.readFileSync(new URL("../mobile/src/shared/reportMap.ts", import.meta.url), "utf8"),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } },
).outputText;
fs.writeFileSync(
  new URL("../public/report-location.js", import.meta.url),
  `// Generated from mobile/src/shared/reportMap.ts; run node scripts/sync-report-map.mjs.\n(function(root) { const exports = {};\n${output}\nroot.EBReportLocation = exports;\n})(typeof window === "undefined" ? globalThis : window);\n`,
);
