import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { chromium } from "playwright-core";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const html = read("public/official.html");
const dbSource = read("public/db.js");
const mapping = dbSource.slice(
  dbSource.indexOf("const residentReports ="),
  dbSource.indexOf("safeSet('eb_reports'"),
);
const raw = [
  { id: "10000000-0000-4000-8000-000000000001", latitude: 13.635123456, longitude: 124.163876543 },
  { id: "10000000-0000-4000-8000-000000000002", latitude: "13.651111", longitude: "124.182222" },
  { id: "10000000-0000-4000-8000-000000000003", latitude: null, longitude: null },
].map((r) => ({
  ...r,
  reporter_id: "resident",
  status: "Pending",
  severity: "Low",
  description: "Submitted report",
  created_at: "2026-10-12T01:00:00Z",
}));
const rows = runInNewContext(mapping + "\nresidentReports;", {
  reports: raw,
  currentEmail: "",
  uid: "official",
  profileById: new Map(),
  canonicalZone: () => "1",
});
assert.equal(rows[0].latitude, raw[0].latitude);
assert.equal(rows[1].longitude, raw[1].longitude);
assert.equal(rows[2].latitude, null);
const normalize = html.slice(
  html.indexOf("function normReport(r)"),
  html.indexOf("function normForm(f)"),
);
const review = html.slice(
  html.indexOf("function viewReport(id)"),
  html.indexOf("function openReportModal()"),
);
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
let mode = "ready",
  requests = [],
  held = [];
// All automated tile traffic is intercepted; tests never scrape OSM tiles.
await page.route("**/*", (route) => {
  const url = route.request().url();
  if (url.startsWith("https://tile.openstreetmap.org/")) {
    requests.push(url);
    if (mode === "slow") {
      held.push(route);
      return;
    }
    if (mode === "error") return route.abort();
    return route.fulfill({
      contentType: "image/png",
      body: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3ioAAAAASUVORK5CYII=",
        "base64",
      ),
    });
  }
  return route.abort();
});
try {
  for (const width of [320, 390, 768, 1280]) {
    await page.goto("about:blank");
    await page.setViewportSize({ width, height: 800 });
    await page.setContent(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""));
    await page.addStyleTag({
      content: read("public/vendor/leaflet/leaflet.css") + read("public/official-report-map.css"),
    });
    for (const path of [
      "public/report-location.js",
      "public/vendor/leaflet/leaflet.js",
      "public/official-report-map.js",
    ])
      await page.addScriptTag({ content: read(path) });
    await page.addScriptTag({
      content: `
      const REPORT_STATUSES=['Pending','For Action','Hazardous','Complied / Resolved'];
      const SEV_IN={Low:'Low'}, WI={};
      ${normalize}
      const REPORTS=${JSON.stringify(rows)}.map(normReport);
      window.granted=true;
      function officialCan(){return window.granted;}
      function escapeArea(value){const node=document.createElement('div');node.textContent=value||'';return node.innerHTML;}
      function repStatusBadge(s){return escapeArea(s);}
      function repSevCell(s){return escapeArea(s);}
      const chain={select(){return this;},eq(){return this;},order(){return this;},then(resolve){return Promise.resolve({data:[],error:null}).then(resolve);}};
      window.EB={supabase:{from(){return chain;}},setReportStatus:async()=>{}};
      window.maps=[];window.markers=[];
      const originalMap=L.map, originalMarker=L.marker;
      L.map=(...args)=>{const map=originalMap(...args);map.on('unload',()=>map.testDisposed=true);window.maps.push(map);return map;};
      L.marker=(...args)=>{const marker=originalMarker(...args);window.markers.push(marker);return marker;};
      ${review}
      let ancestor=document.getElementById('rep-modal');while(ancestor){ancestor.style.display='block';ancestor=ancestor.parentElement;}
      document.getElementById('rep-modal').style.display='none';
    `,
    });
    const count = requests.length;
    assert.equal(await page.locator(".leaflet-container").count(), 0);
    assert.equal(requests.length, count);
    await page.evaluate(() => viewReport(REPORTS[0].id));
    await page.waitForFunction(() =>
      document
        .querySelector('.rep-location-section [role="status"]')
        .textContent.includes("Map loaded"),
    );
    assert.equal(await page.locator(".rep-location-pin svg path").getAttribute("fill"), "#dc2626");
    assert.deepEqual(
      await page.evaluate(() => ({
        lat: markers.at(-1).getLatLng().lat,
        lng: markers.at(-1).getLatLng().lng,
      })),
      { lat: raw[0].latitude, lng: raw[0].longitude },
    );
    await page.locator(".rep-location-pin").click();
    const popup = await page.locator(".leaflet-popup-content").innerText();
    assert.ok(
      popup.includes("Reported Illegal Dumping Location") &&
        !popup.includes(raw[0].id) &&
        popup.includes("13.635123"),
    );
    assert.ok(!(await page.locator("#rep-modal-body").innerText()).includes(raw[0].id));
    const link = await page.locator(".rep-location-actions a").getAttribute("href");
    assert.equal(new URL(link).searchParams.get("query"), `${raw[0].latitude},${raw[0].longitude}`);
    assert.equal(await page.locator(".rep-location-actions a").getAttribute("target"), "_blank");
    const zoom = await page.evaluate(() => maps.at(-1).getZoom());
    await page.locator(".leaflet-control-zoom-in").click();
    await page.waitForFunction((z) => maps.at(-1).getZoom() === z + 1, zoom);
    assert.ok(
      await page.evaluate(() => maps.at(-1).dragging.enabled() && maps.at(-1).touchZoom.enabled()),
    );
    await page.evaluate(() => maps.at(-1).panBy([30, 20], { animate: false }));
    assert.deepEqual(
      await page.evaluate(() => ({
        lat: markers.at(-1).getLatLng().lat,
        lng: markers.at(-1).getLatLng().lng,
      })),
      { lat: raw[0].latitude, lng: raw[0].longitude },
    );
    await page.setViewportSize({ width: Math.max(320, width - 70), height: 700 });
    await page.waitForFunction(
      () => maps.at(-1).getSize().x === document.querySelector(".rep-location-map").clientWidth,
    );
    const dimensions = await page.locator("#rep-modal-body").evaluate((node) => ({
      w: node.clientWidth,
      sw: node.scrollWidth,
      h: node.getBoundingClientRect().height,
    }));
    assert.ok(
      dimensions.sw <= dimensions.w + 1 && dimensions.h <= 596,
      `responsive modal at ${width}px`,
    );
    await page.evaluate(() => viewReport(REPORTS[1].id));
    assert.ok(await page.evaluate(() => maps.at(-2).testDisposed));
    assert.equal(await page.locator(".leaflet-container").count(), 1);
    assert.equal(
      await page.evaluate(() => markers.at(-1).getLatLng().lng),
      Number(raw[1].longitude),
    );
    await page.evaluate(() => viewReport(REPORTS[2].id));
    assert.equal(await page.locator(".leaflet-container").count(), 0);
    assert.ok(
      (await page.locator("#rep-incident-location").innerText()).includes("Location not available"),
    );
    assert.equal(await page.locator(".rep-location-actions a").count(), 0);
    const invalidCount = requests.length;
    for (const pair of [
      [0, 0],
      [91, 124],
      [13, 181],
      [null, 124],
      ["", 124],
      ["bad", 124],
      [Infinity, 124],
      [false, 124],
    ]) {
      await page.evaluate(
        ([latitude, longitude]) =>
          EBReportMap.render(document.getElementById("rep-incident-location"), {
            latitude,
            longitude,
          }),
        pair,
      );
      assert.equal(await page.locator(".leaflet-container").count(), 0);
    }
    assert.equal(requests.length, invalidCount);
    await page.evaluate(() => {
      window.granted = false;
      viewReport(REPORTS[0].id);
    });
    assert.equal(await page.locator(".leaflet-container").count(), 0);
    await page.evaluate(() => {
      window.granted = true;
      viewReport(REPORTS[0].id);
    });
    await page.evaluate(() => {
      window.granted = false;
      document.dispatchEvent(new Event("eb:permissions"));
    });
    assert.ok(await page.evaluate(() => maps.at(-1).testDisposed));
    assert.equal(await page.locator("#rep-modal").evaluate((n) => n.style.display), "none");
    assert.deepEqual(errors, []);
  }
  await page.clock.install();
  mode = "slow";
  await page.evaluate(() => {
    window.granted = true;
    // A fresh area prevents Chrome's decoded image cache masking the slow-provider fixture.
    REPORTS[0].latitude = 14.101234;
    REPORTS[0].longitude = 123.901234;
    viewReport(REPORTS[0].id);
  });
  await page.clock.runFor(15001);
  assert.ok(
    (await page.locator('.rep-location-section [role="status"]').innerText()).includes("slow"),
    await page.locator('.rep-location-section [role="status"]').innerText(),
  );
  assert.equal(await page.locator(".rep-location-pin").count(), 1);
  for (const route of held.splice(0)) await route.abort();
  mode = "ready";
  await page.locator(".rep-location-actions button").click();
  await page.waitForFunction(() =>
    document
      .querySelector('.rep-location-section [role="status"]')
      .textContent.includes("Map loaded"),
  );
  await page.evaluate(() => closeReportModal());
  mode = "error";
  await page.evaluate(() => {
    REPORTS[1].latitude = 14.201234;
    REPORTS[1].longitude = 123.801234;
    viewReport(REPORTS[1].id);
  });
  await page.waitForFunction(() => !document.querySelector(".rep-location-actions button").hidden);
  assert.equal(await page.locator(".rep-location-pin").count(), 1);
  await page.evaluate(() => closeReportModal());
  assert.ok(await page.evaluate(() => maps.every((map) => map.testDisposed)));
  assert.ok(requests.every((url) => !url.includes("resident") && !url.includes(raw[0].id)));
  assert.deepEqual(errors, []);
  console.log(
    "Real Leaflet: GPS hydration, report switching/cleanup, popup, exact Maps link, zoom/pan, denied access, invalid GPS, resize at four widths, slow/error tiles and retry passed.",
  );
} finally {
  for (const route of held.splice(0)) await route.abort().catch(() => {});
  await browser.close();
}
