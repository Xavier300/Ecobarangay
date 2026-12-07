import { mkdir, copyFile } from "node:fs/promises";
const vendor = new URL("../public/vendor/pdf/", import.meta.url);
await mkdir(vendor, { recursive: true });
for (const [source, target] of [
  ["jspdf/dist/jspdf.umd.min.js", "jspdf.umd.min.js"],
  ["jspdf-autotable/dist/jspdf.plugin.autotable.min.js", "jspdf.plugin.autotable.min.js"],
  ["jspdf/LICENSE", "jspdf-LICENSE.txt"],
  ["jspdf-autotable/LICENSE.txt", "autotable-LICENSE.txt"],
])
  await copyFile(new URL("../node_modules/" + source, import.meta.url), new URL(target, vendor));
