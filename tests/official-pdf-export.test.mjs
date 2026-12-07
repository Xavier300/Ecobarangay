import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
const html = readFileSync(new URL("../public/official.html", import.meta.url), "utf8");
const db = readFileSync(new URL("../public/db.js", import.meta.url), "utf8");
const fn = (name) =>
  html.match(new RegExp("function " + name + "\\([^\\n]*?\\)\\{[\\s\\S]*?\\n}"))[0];
test("Official section exports retain current filters and every matching row beyond the table page", () => {
  let output;
  const fields = {
    "rf-search": "selected",
    "rf-zone": "Zone 1",
    "rf-sev": "High",
    "cf-search": "Selected",
    "cf-zone": "Zone 1",
    "cf-status": "Pending",
    "wf-search": "Selected",
    "wf-zone": "Zone 1",
    "wf-status": "Scheduled",
  };
  const selected = {
    id: "record-1",
    reporter: "Selected Resident",
    reporterEmail: "test@example.test",
    zone: "Zone 1",
    location: "Test public place",
    sev: "High",
    status: "Pending",
    date: "2026-10-12",
    notes: "A real fixture declaration",
    officialNotes: "",
  };
  const c = {
    id: "form-1",
    name: "Selected Household",
    zone: "Zone 1",
    status: "Pending",
    date: "2026-10-13",
    ready: true,
    waste: ["Recyc"],
    notes: "Plastic bottles — 5 items",
  };
  const w = {
    date: new Date("2026-10-13T12:00:00+08:00"),
    zoneName: "Zone 1",
    collector: "Selected Collector",
    status: "Scheduled",
    waste: ["Recyc"],
    time: "6 AM",
  };
  const context = {
    REPORTS: [selected, { ...selected, id: "excluded", zone: "Zone 2" }],
    REP_FILTER: "Pending",
    COMP: [c, { ...c, id: "excluded-form", zone: "Zone 2" }],
    WEEK: [w, { ...w, zoneName: "Zone 2" }],
    MONTHS: ["Jan", "Feb"],
    document: { getElementById: (id) => ({ value: fields[id] || "" }) },
    compStatusLabel: (s) => s,
    window: {
      EBOfficialPDF: {
        exportSection: (options) => {
          output = { permission: options.permission, ...options.build() };
        },
      },
    },
  };
  runInNewContext(
    [
      "filteredReports",
      "filteredComp",
      "filteredWeek",
      "exportReportsPDF",
      "exportCompPDF",
      "exportSchedPDF",
    ]
      .map(fn)
      .join("\n"),
    context,
  );
  for (const [method, permission] of [
    ["exportReportsPDF", "reports.view"],
    ["exportCompPDF", "compliance.view"],
    ["exportSchedPDF", "schedules.view"],
  ]) {
    context[method]();
    assert.equal(output.permission, permission);
    assert.equal(output.tables[0].rows.length, 1);
    assert.match(output.filters, /Zone 1/);
  }
  context.exportReportsPDF();
  assert.equal(output.tables[0].columns.includes("ID"), false);
  assert.equal(output.tables[0].rows[0].length, output.tables[0].columns.length);
  assert.equal(JSON.stringify(output.tables[0].rows).includes(selected.id), false);
  context.exportCompPDF();
  assert.match(output.tables[0].rows[0][5], /5 items/);
  assert.ok(
    !readFileSync(new URL("../public/admin.html", import.meta.url), "utf8").includes(
      "official-pdf.js",
    ),
  );
});
test("export authorization fails closed for missing, disabled, ambiguous and unauthorized identities", async () => {
  const source = db.match(/async function authorizeOfficialExport\(permission\) \{[\s\S]*?\n}/)[0];
  for (const [role, status, allowed, multiple, expected] of [
    ["official", "Active", true, false, true],
    ["admin", "Active", false, false, true],
    ["resident", "Active", true, false, false],
    ["collector", "Active", true, false, false],
    ["official", "Disabled", true, false, false],
    ["official", "Active", false, false, false],
    ["official", "Active", true, true, false],
  ]) {
    const query = {
      select() {
        return this;
      },
      eq() {
        return this;
      },
      async maybeSingle() {
        return { data: { status } };
      },
      then(resolve) {
        return Promise.resolve({
          data: multiple ? [{ role }, { role: "resident" }] : [{ role }],
        }).then(resolve);
      },
    };
    const context = {
      state: { role, session: { user: { id: "actor" } } },
      sb: {
        auth: { getUser: async () => ({ data: { user: { id: "actor" } } }) },
        from: () => query,
        rpc: async () => ({ data: allowed }),
      },
    };
    runInNewContext(source, context);
    if (expected) assert.equal(await context.authorizeOfficialExport("compliance.view"), "actor");
    else await assert.rejects(context.authorizeOfficialExport("compliance.view"));
  }
});
test("fresh export reads all authorized pages and rejects incomplete or changed results", async () => {
  const source = db.match(/async function readExportRecords\(table\) \{[\s\S]*?\n}/)[0];
  for (const mode of ["ok", "changed", "error", "empty"]) {
    const calls = [];
    const context = {
      state: { session: { user: { id: "actor" } } },
      sb: {
        from() {
          let offset;
          return {
            select() {
              return this;
            },
            order() {
              return this;
            },
            range(start, end) {
              offset = start;
              calls.push([start, end]);
              return this;
            },
            then(resolve) {
              const remaining = 1005 - offset;
              return Promise.resolve({
                data:
                  mode === "empty"
                    ? []
                    : Array.from({ length: Math.min(1000, remaining) }, (_, i) => ({
                        id: offset + i,
                      })),
                count: mode === "changed" && offset ? 1006 : 1005,
                error: mode === "error" ? {} : null,
              }).then(resolve);
            },
          };
        },
      },
    };
    runInNewContext(source, context);
    if (mode === "ok") {
      assert.equal((await context.readExportRecords("reports")).data.length, 1005);
      assert.deepEqual(calls, [
        [0, 999],
        [1000, 1999],
      ]);
    } else await assert.rejects(context.readExportRecords("reports"));
  }
});
