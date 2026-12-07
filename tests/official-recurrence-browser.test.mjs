import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
const html = readFileSync(new URL("../public/official.html", import.meta.url), "utf8");
const core = readFileSync(new URL("../public/collection-dates.js", import.meta.url), "utf8");
const modal = html.slice(
  html.indexOf("function openZoneModal("),
  html.indexOf("function saveZone(){"),
);
const collectorSelect = html.slice(
  html.indexOf("function activeCollectors(){"),
  html.indexOf("// Auto-sync schedules"),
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
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.clock.install({ time: new Date("2026-10-10T07:00:00+08:00") });
    await page.route("**/*", (route) => route.abort());
    await page.setContent(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""));
    await page.addScriptTag({ content: core });
    await page.addScriptTag({
      content: `
      const DAYS=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
      const WASTE_TYPES=[{k:'Bio',name:'Biodegradable',ico:''}];
      let ZONE_EDIT_ID=null;
      const ZONES=[{id:'history',name:'Zone 1',date:'2026-10-06',color:'#22c55e',days:[],waste:['Bio'],start:'06:00',end:'08:00'}];
      function renderAreaZones(){document.getElementById('zm-name').innerHTML='<option>Zone 1</option>';}
      function annZoneColor(){return '#22c55e';}
      function setScheduleColor(color){document.getElementById('zm-color').value=color;}
      let choices=[{id:'collector-1',name:'Same name',email:'one@example.test',role:'Collector',status:'Active'}, {id:'collector-2',name:'Same name',email:'two@example.test',role:'Collector',status:'Active'}, {id:'collector-3',name:'<img src=x onerror=alert(1)>',email:'three@example.test',role:'Collector',status:'Active'}];
      function collectorChoices(){return choices;}
      ${collectorSelect}
      ${modal}
      openZoneModal(null);
    `,
    });
    assert.equal(await page.locator("#zm-coll option").count(), 4);
    await page.locator("#zm-coll").selectOption("collector-2");
    assert.equal(await page.locator("#zm-coll").inputValue(), "collector-2");
    assert.equal(await page.locator("#zm-coll img").count(), 0);
    await page.evaluate(() => populateCollectorSelect("collector-2"));
    assert.equal(await page.locator("#zm-coll").inputValue(), "collector-2");
    await page.evaluate(() => {
      choices = null;
      populateCollectorSelect();
    });
    assert.match(await page.locator("#zm-coll").innerText(), /Could not load collectors/);
    await page.evaluate(() => {
      choices = [];
      populateCollectorSelect();
    });
    assert.match(await page.locator("#zm-coll").innerText(), /No active collectors/);
    assert.equal(await page.locator("#zm-date").inputValue(), "2026-10-10");
    assert.equal(await page.locator("#zm-date").getAttribute("min"), "2026-10-10");
    await page.locator("#zm-frequency").selectOption("weekly");
    await page.locator('#zm-days input[value="Tue"]').check();
    const preview = await page.locator("#zm-recurrence-preview").innerText();
    assert.match(preview, /Every Tue/);
    for (const day of [13, 20, 27]) assert.ok(preview.includes(`October ${day}`));
    assert.ok(!preview.includes("October 6"));
    await page.locator("#zm-date").fill("2026-10-21");
    assert.ok((await page.locator("#zm-recurrence-preview").innerText()).includes("October 27"));
    await page.locator("#zm-date").fill("2026-10-06");
    assert.equal(await page.locator("#zm-date").evaluate((input) => input.checkValidity()), false);
    await page.evaluate(() => openZoneModal("history"));
    assert.equal(await page.locator("#zm-date").inputValue(), "2026-10-06");
    assert.equal(await page.locator("#zm-date").getAttribute("min"), "");
    assert.ok(
      await page.locator("#zoneModalBg").evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Official schedule: Manila date defaults, minimum dates, three-date weekly previews, historical editing, and four responsive widths pass.",
  );
} finally {
  await browser.close();
}
