import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { chromium } from "playwright-core";

const db = readFileSync(new URL("../public/db.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../public/official.html", import.meta.url), "utf8");
const helpers = db.slice(
  db.indexOf("function announcementCalendarDate("),
  db.indexOf("async function getReportPhotoSignedUrl("),
);
const api = db.slice(
  db.indexOf("async function addAnnouncement("),
  db.indexOf("async function notifyAnnouncement("),
);
const writes = [];
const context = {
  state: { session: { user: { id: "official" } } },
  hydrateAll: async () => {},
  sb: {
    from() {
      return {
        insert(patch) {
          writes.push(patch);
          return this;
        },
        update(patch) {
          writes.push(patch);
          return this;
        },
        select() {
          return this;
        },
        single: async () => ({ data: {}, error: null }),
        eq: async () => ({ error: null }),
      };
    },
  },
};
runInNewContext(helpers + api, context);
assert.equal(context.announcementCalendarDate("2026-10-10T16:30:00Z"), "2026-10-11");
assert.equal(context.announcementCalendarDate("invalid"), "");
assert.equal(context.announcementScheduleTimestamp(""), null);
for (const date of ["2000-01-01", "2099-02-30", "May 17, 2099"])
  assert.throws(() => context.announcementScheduleTimestamp(date));
assert.equal(context.announcementScheduleTimestamp("2099-05-17"), "2099-05-17T00:00:00+08:00");
const original = "2099-05-16T20:30:00Z";
assert.equal(context.announcementScheduleTimestamp("2099-05-17", original), original);
await context.addAnnouncement({ status: "Scheduled", scheduled_at: "2099-05-17T00:00:00+08:00" });
assert.equal(writes.at(-1).scheduled_at, "2099-05-17T00:00:00+08:00");
await context.updateAnnouncement("record", {
  status: "Scheduled",
  scheduled_at: "2099-05-18T00:00:00+08:00",
});
assert.equal(writes.at(-1).scheduled_at, "2099-05-18T00:00:00+08:00");
await context.updateAnnouncement("record", { status: "Published" });
assert.equal(writes.at(-1).scheduled_at, null);
await context.publishAnnouncement("record");
assert.equal(writes.at(-1).scheduled_at, null);
await assert.rejects(context.addAnnouncement({ status: "Scheduled", scheduled_at: "2000-01-01" }));

const normalizer = html.slice(
  html.indexOf("  function normAnn("),
  html.indexOf("  function normLog("),
);
assert.equal(
  runInNewContext(normalizer + "\nnormAnn", {})({ scheduled_at: original }).scheduled_at,
  original,
);
const edit = html.slice(html.indexOf("function editAnn("), html.indexOf("function publishAnn("));
const submit = html.slice(
  html.indexOf("  window.submitAnn = async function(){"),
  html.indexOf("  window.publishAnn ="),
);
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  for (const width of [320, 390, 768, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 800 },
      timezoneId: "America/Los_Angeles",
    });
    await page.route("**/*", (route) => route.abort());
    await page.setContent(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""));
    await page.addScriptTag({
      content: `
      ${helpers}
      let ANN_EDIT_ID=null;let ANN_WASTE=new Set();
      const ANNOUNCEMENTS=[{id:'existing',title:'Scheduled',msg:'Body',type:'📌 Info',waste:[],status:'Scheduled',scheduled_at:'2099-05-16T20:30:00Z'}];
      window.calls=[];window.alerts=[];window.alert=value=>alerts.push(value);
      window.EB={announcementCalendarDate,announcementScheduleTimestamp,addAnnouncement:async p=>calls.push(p),updateAnnouncement:async(id,p)=>calls.push(p)};
      function annZoneName(){return null;}function renderAnnZonePicker(){}function renderAnnWastePicker(){}
      ${edit}
      ${submit}
      let ancestor=document.getElementById('a-announce');while(ancestor){ancestor.style.display='block';ancestor=ancestor.parentElement;}
      cancelAnn();
    `,
    });
    const field = page.locator("#ann-sched");
    assert.equal(await field.getAttribute("type"), "date");
    assert.equal(
      await field.getAttribute("min"),
      await page.evaluate(() => EB.announcementCalendarDate()),
    );
    await page.evaluate(() => editAnn("existing"));
    assert.equal(await field.inputValue(), "2099-05-17");
    await page.evaluate(() => submitAnn());
    assert.equal(await page.evaluate(() => calls.at(-1).scheduled_at), original);
    await page.evaluate(() => editAnn("existing"));
    await field.fill("2099-05-18");
    await page.evaluate(() => submitAnn());
    assert.equal(await page.evaluate(() => calls.at(-1).scheduled_at), "2099-05-18T00:00:00+08:00");
    await page.evaluate(() => editAnn("existing"));
    await field.fill("2000-01-01");
    await page.evaluate(() => submitAnn());
    assert.equal(await page.evaluate(() => calls.length), 2);
    assert.match(await page.evaluate(() => alerts.at(-1)), /future schedule date/);
    await field.fill("");
    await page.evaluate(() => submitAnn());
    assert.equal(await page.evaluate(() => calls.at(-1).status), "Published");
    assert.equal(await page.evaluate(() => calls.at(-1).scheduled_at), null);
    const box = await field.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width + 1, `date input overflow at ${width}`);
    await page.close();
  }
  console.log(
    "Calendar, Manila dates, create/update/clear, legacy times, past-date guards and responsive checks passed.",
  );
} finally {
  await browser.close();
}
