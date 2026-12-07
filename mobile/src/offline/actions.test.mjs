import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { registerHooks } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const state = (globalThis.offlineActionTests = {
  offline: true,
  files: new Map(),
  records: new Map(),
  calls: [],
  counter: 0,
  error: null,
  commitThenFail: false,
});
registerHooks({
  resolve(specifier, context, next) {
    if (
      ["expo-crypto", "expo-file-system"].includes(specifier) ||
      /\/(supabase\/client|services\/resident|services\/collector|offline\/connection)$/.test(
        specifier,
      ) ||
      specifier === "./connection"
    )
      return { url: `offline-test:${specifier}`, shortCircuit: true };
    if (
      specifier.startsWith(".") &&
      context.parentURL?.startsWith("file:") &&
      !/\.[a-z]+$/i.test(specifier)
    ) {
      const url = new URL(specifier + ".ts", context.parentURL);
      if (existsSync(fileURLToPath(url))) return next(url.href, context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    const shared = "const s=globalThis.offlineActionTests;";
    let source;
    if (url === "offline-test:expo-crypto")
      source = shared + "export function randomUUID(){return 'op-'+(++s.counter)}";
    if (url === "offline-test:expo-file-system")
      source =
        shared +
        `
      export const Paths={document:'file:///documents'};
      export class Directory {constructor(...parts){this.uri=parts.map(part=>part.uri||part).join('/')} create(){}}
      export class File {constructor(...parts){this.uri=parts.map(part=>part.uri||part).join('/')} get exists(){return s.files.has(this.uri)} get size(){return s.files.get(this.uri)?.size||0} get type(){return s.files.get(this.uri)?.type||''} copy(file){s.files.set(file.uri,{...s.files.get(this.uri)})} delete(){s.files.delete(this.uri)}}`;
    if (url.endsWith("connection"))
      source =
        shared +
        `export function isOffline(){return s.offline} export function connectionFailed(){s.offline=true} export function isConnectionError(error){return error?.message==='Network request failed'}`;
    if (url.endsWith("services/resident"))
      source =
        shared +
        `
      function submit(table,input,id){s.calls.push([table,input,id]);if(s.error&&!s.commitThenFail)throw s.error;s.records.set(table+':'+id,{id,reporter_id:input.userId,resident_id:input.userId});if(s.error)throw s.error;return {id}}
      export async function submitResidentReport(input,id){return submit('reports',input,id)}
      export async function submitComplianceForm(input,id){return submit('compliance_forms',input,id)}`;
    if (url.endsWith("services/collector"))
      source =
        shared +
        `export async function reviewComplianceForm(id,decision,comment){s.calls.push(['review',id,decision,comment]);if(s.error)throw s.error;const row=s.records.get('compliance_forms:'+id);if(!row||row.status!=='Under Review')throw Error('Already reviewed');row.status=decision;row.review_comment=comment}`;
    if (url.endsWith("supabase/client"))
      source =
        shared +
        `export const supabase={from(table){const filters=[];let update;const query={select(){return query},eq(key,value){filters.push([key,value]);return query},update(payload){update=payload;return query},async maybeSingle(){let row=[...s.records.entries()].filter(([key])=>key.startsWith(table+':')).map(([,value])=>value).find(row=>filters.every(([key,value])=>row[key]===value))||null;if(update&&row){s.calls.push(['update',table,filters,update]);Object.assign(row,update)}return {data:row,error:null}}};return query}}`;
    return source ? { format: "module", source, shortCircuit: true } : next(url, context);
  },
});
const store = await import("./store.ts");
const actions = await import("./actions.ts");
const { barangayToday } = await import("../shared/complianceDate.ts");
const profile = {
  full_name: "Resident",
  phone: "09123456789",
  zone: "Zone 1",
  status: "Active",
  avatar_url: null,
};
function account(role = "resident", id = "resident") {
  store.saveAccount({ id }, role, profile);
  const a = store.savedAccount();
  actions.setVerifiedAccount(a);
  return a;
}
const report = {
  userId: "resident",
  wasteType: "Plastic",
  severity: "Medium",
  description: "Dumped waste",
  location: "Zone 1",
  latitude: null,
  longitude: null,
  photo: null,
};
const form = {
  userId: "resident",
  address: "Address",
  scheduleId: null,
  date: barangayToday(),
  wasteTypes: ["Bio"],
  remarks: "",
  ready: true,
};
beforeEach(() => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
    key: (index) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
  };
  Object.assign(state, {
    offline: true,
    files: new Map(),
    records: new Map(),
    calls: [],
    counter: 0,
    error: null,
    commitThenFail: false,
  });
  actions.setVerifiedAccount(null);
});
test("offline reports copy photos to durable storage before confirming saved status", async () => {
  account();
  state.files.set("file:///cache/photo.jpg", { size: 500, type: "image/jpeg" });
  const result = await actions.saveResidentReport({
    ...report,
    photo: { uri: "file:///cache/photo.jpg", width: 100, height: 100 },
  });
  assert.equal(result.queued, true);
  assert.equal(state.calls.length, 0);
  const saved = store.pendingActions("resident")[0];
  assert.match(saved.operation.input.photo.uri, /documents\/offline-reports\/resident\/op-1.jpg/);
  state.files.delete("file:///cache/photo.jpg");
  assert.equal(state.files.has(saved.operation.input.photo.uri), true);
  actions.discardSavedAction("resident", saved.id);
  assert.equal(store.pendingActions("resident").length, 0);
  assert.equal(state.files.size, 0);
});

test("incident GPS is retained exactly through offline saving and verified reconnect sync", async () => {
  const current = account();
  const input = { ...report, latitude: 13.635123456, longitude: 124.163876543 };
  await actions.saveResidentReport(input);
  const saved = store.pendingActions("resident")[0];
  assert.equal(saved.operation.input.latitude, input.latitude);
  assert.equal(saved.operation.input.longitude, input.longitude);
  state.offline = false;
  await actions.syncSavedActions(current);
  assert.equal(store.pendingActions("resident").length, 0);
  assert.equal(state.calls[0][1].latitude, input.latitude);
  assert.equal(state.calls[0][1].longitude, input.longitude);
});

test("invalid or incomplete GPS never enters the offline outbox", async () => {
  account();
  for (const [latitude, longitude] of [
    [0, 0],
    [91, 124],
    [13, null],
    [NaN, 124],
  ]) {
    await assert.rejects(
      actions.saveResidentReport({ ...report, latitude, longitude }),
      /valid incident location/,
    );
  }
  assert.equal(store.pendingActions("resident").length, 0);
});
test("declared item counts survive offline saving and reconnect synchronization unchanged", async () => {
  const current = account();
  const remarks = JSON.stringify({
    ecobarangay_declaration: 1,
    items: [{ category: "Recyc", item: "Cardboard", quantity: 3 }],
    remarks: "By the gate",
  });
  const result = await actions.saveComplianceForm({ ...form, wasteTypes: ["Recyc"], remarks });
  assert.equal(result.queued, true);
  const saved = store.pendingActions("resident").find((item) => item.id === result.id);
  assert.equal(saved.operation.input.remarks, remarks);
  state.offline = false;
  await actions.syncSavedActions(current);
  assert.equal(store.pendingActions("resident").length, 0);
  assert.ok(
    state.calls.some((call) => call[0] === "compliance_forms" && call[1].remarks === remarks),
  );
});
test("bad photos and invalid forms never enter the outbox", async () => {
  account();
  state.files.set("file:///large.jpg", { size: 6 * 1024 * 1024, type: "image/jpeg" });
  await assert.rejects(
    actions.saveResidentReport({ ...report, photo: { uri: "file:///large.jpg" } }),
    /5 MB/,
  );
  for (const changes of [
    { date: "2000-01-01" },
    { address: "" },
    { wasteTypes: [] },
    { ready: false },
  ])
    await assert.rejects(actions.saveComplianceForm({ ...form, ...changes }));
  assert.equal(store.pendingActions("resident").length, 0);
});
test("offline cached identity cannot sync until live verification returns", async () => {
  const a = account();
  await actions.saveResidentReport(report);
  state.offline = false;
  actions.setVerifiedAccount(null);
  await actions.syncSavedActions(a);
  assert.equal(state.calls.length, 0);
  actions.setVerifiedAccount(a);
  await actions.syncSavedActions(a);
  assert.equal(state.calls.length, 1);
  assert.equal(store.pendingActions("resident").length, 0);
});
test("uncertain server commit retries the original ID without submitting a duplicate", async () => {
  const a = account();
  state.offline = false;
  state.error = new Error("Network request failed");
  state.commitThenFail = true;
  const result = await actions.saveResidentReport(report);
  assert.equal(result.queued, true);
  assert.equal(state.offline, true);
  assert.equal(state.calls[0][2], result.id);
  state.offline = false;
  state.error = null;
  await actions.syncSavedActions(a);
  assert.equal(state.calls.length, 1);
  assert.equal(state.records.size, 1);
  assert.equal(store.pendingActions("resident").length, 0);
});
test("a successful photo sync removes the local copy only after confirmation", async () => {
  const a = account();
  state.files.set("file:///camera.jpg", { size: 100, type: "image/jpeg" });
  await actions.saveResidentReport({
    ...report,
    photo: { uri: "file:///camera.jpg", width: 1, height: 1 },
  });
  const path = store.pendingActions("resident")[0].operation.input.photo.uri;
  state.offline = false;
  await actions.syncSavedActions(a);
  assert.equal(state.files.has(path), false);
  assert.equal(state.files.has("file:///camera.jpg"), true);
});
test("another user's identity cannot read cached data or submit another owner's operation", async () => {
  account();
  await assert.rejects(
    actions.saveResidentReport({ ...report, userId: "other" }),
    /correct account/,
  );
  await assert.rejects(
    actions.loadSavedData("other", async () => []),
    /Sign in online/,
  );
  account("collector", "collector");
  await assert.rejects(
    actions.saveResidentReport({ ...report, userId: "collector" }),
    /correct account/,
  );
});
test("data is cached only under the current verified account; only connection errors fall back", async () => {
  const a = account();
  state.offline = false;
  assert.deepEqual(await actions.loadSavedData("resident", async () => ({ reports: ["saved"] })), {
    reports: ["saved"],
  });
  assert.deepEqual(
    await actions.loadSavedData("resident", async () => {
      throw new Error("Network request failed");
    }),
    { reports: ["saved"] },
  );
  state.offline = false;
  await assert.rejects(
    actions.loadSavedData("resident", async () => {
      throw new Error("Permission denied");
    }),
    /Permission denied/,
  );
  await assert.rejects(
    actions.loadSavedData("resident", async () => {
      account("resident", "other");
      return ["wrong account"];
    }),
    /account changed/,
  );
  assert.equal(store.cachedData(a), null);
});
test("offline users without saved data receive an actionable empty-cache error", async () => {
  account();
  await assert.rejects(
    actions.loadSavedData("resident", async () => assert.fail("must not fetch")),
    /Connect once/,
  );
});
test("one compliance declaration per date is kept until synced or removed", async () => {
  account();
  await actions.saveComplianceForm(form);
  await assert.rejects(actions.saveComplianceForm(form), /already saved/);
  assert.equal(store.pendingActions("resident").length, 1);
});
test("collector updates still require the assigned route and original pending state", async () => {
  const a = account("collector", "collector");
  state.records.set("schedules:own", { id: "own", collector_id: "collector", status: "Scheduled" });
  state.records.set("schedules:other", { id: "other", collector_id: "other", status: "Scheduled" });
  await actions.saveCollectionComplete("collector", "own");
  await actions.saveCollectionComplete("collector", "other");
  state.offline = false;
  await actions.syncSavedActions(a);
  assert.equal(state.records.get("schedules:own").status, "Completed");
  assert.equal(state.records.get("schedules:other").status, "Scheduled");
  assert.equal(store.pendingActions("collector")[0].status, "failed");
});
test("collector review conflicts remain failed and do not overwrite an existing decision", async () => {
  const a = account("collector", "collector");
  state.records.set("compliance_forms:form", {
    id: "form",
    status: "Under Review",
    review_comment: null,
  });
  await actions.saveComplianceReview("collector", "form", "Rejected", "Not segregated");
  state.records.get("compliance_forms:form").status = "Verified";
  state.offline = false;
  await actions.syncSavedActions(a);
  assert.equal(state.records.get("compliance_forms:form").status, "Verified");
  assert.equal(store.pendingActions("collector")[0].status, "failed");
});

test("online Collector completion reaches the actual Official collection table renderer", async () => {
  account("collector", "collector");
  state.offline = false;
  const row = {
    id: "connected-route",
    collector_id: "collector",
    zone: "Zone 1",
    status: "Scheduled",
    day_of_week: "Sat",
    time_start: "08:00",
    time_end: "10:00",
    notes: '{"collection_date":"2026-10-10"}',
  };
  state.records.set("schedules:" + row.id, row);
  const result = await actions.saveCollectionComplete("collector", row.id);
  assert.equal(result.queued, false);
  assert.equal(row.status, "Completed");
  assert.equal(store.pendingActions("collector").length, 0);
  assert.equal(state.calls.filter((call) => call[0] === "update").length, 1);

  const html = readFileSync(new URL("../../../public/official.html", import.meta.url), "utf8");
  const core = readFileSync(
    new URL("../../../public/collection-dates.js", import.meta.url),
    "utf8",
  );
  const renderer = html.slice(
    html.indexOf("function generateWeek(){"),
    html.indexOf("async function markCollection("),
  );
  const body = { innerHTML: "" };
  const statusFilter = { value: "" };
  const context = {
    window: {},
    document: {
      getElementById: (id) =>
        id === "sch-week-body" ? body : id === "wf-status" ? statusFilter : null,
    },
    WEEK: [],
    ZONES: [
      {
        id: "group",
        name: "Zone 1",
        rows: [row],
        waste: ["Bio"],
        collector: "Collector",
        color: "#22c55e",
      },
    ],
    fmtTime: (value) => value,
    escapeArea: (value) => value,
    scheduleColorName: () => "Green",
    wasteChips: () => "Biodegradable",
    officialCan: () => false,
  };
  runInNewContext(core, context);
  runInNewContext(renderer + "\ngenerateWeek(); renderWeek();", context);
  assert.equal(context.WEEK[0].recordId, row.id);
  assert.equal(context.WEEK[0].status, "Completed");
  assert.match(body.innerHTML, />Completed<\/span>/);
  statusFilter.value = "Scheduled";
  runInNewContext("renderWeek();", context);
  assert.match(body.innerHTML, /No collections match your filters/);
  statusFilter.value = "Completed";
  runInNewContext("renderWeek();", context);
  assert.match(body.innerHTML, />Completed<\/span>/);
});

test("offline collection remains Scheduled until verified sync and retries do not repeat completion", async () => {
  const a = account("collector", "collector");
  const row = { id: "offline-route", collector_id: "collector", status: "Scheduled" };
  state.records.set("schedules:" + row.id, row);
  const pending = await actions.saveCollectionComplete("collector", row.id);
  assert.equal(pending.queued, true);
  assert.equal(row.status, "Scheduled");
  assert.equal(state.calls.length, 0);
  state.offline = false;
  await actions.syncSavedActions(a);
  assert.equal(row.status, "Completed");
  assert.equal(store.pendingActions("collector").length, 0);
  const retry = await actions.saveCollectionComplete("collector", row.id);
  assert.equal(retry.queued, false);
  assert.equal(state.calls.filter((call) => call[0] === "update").length, 1);
});

test("online reassigned collection fails without claiming completion or updating another Collector's route", async () => {
  account("collector", "collector");
  state.offline = false;
  const row = { id: "reassigned-route", collector_id: "other", status: "Scheduled" };
  state.records.set("schedules:" + row.id, row);
  await assert.rejects(actions.saveCollectionComplete("collector", row.id), /no longer assigned/);
  assert.equal(row.status, "Scheduled");
  assert.equal(state.calls.length, 0);
  assert.equal(store.pendingActions("collector")[0].status, "failed");
});
