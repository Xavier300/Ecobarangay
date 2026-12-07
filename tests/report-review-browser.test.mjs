import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const html = readFileSync(new URL("../public/official.html", import.meta.url), "utf8");
const reviewCode = html.slice(
  html.indexOf("function viewReport(id)"),
  html.indexOf("function openReportModal()"),
);
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) => route.abort());
  for (const width of [320, 390, 768, 1280]) {
    await page.goto("about:blank");
    await page.setViewportSize({ width, height: 800 });
    await page.setContent(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""));
    await page.addScriptTag({
      content: `
      const REPORT_STATUSES=['Pending','For Action','Hazardous','Complied / Resolved'];
      const REPORTS=[{id:'10000000-0000-4000-8000-000000000001',status:'Hazardous',officialNotes:'Chemical waste.',reporter:'Resident',location:'River',notes:'Dumping',sev:'High',version:'2026-10-09T01:00:00Z',hasHazardousHistory:true}];
      function officialCan(){return true;}
      function escapeArea(value){const node=document.createElement('div');node.textContent=value||'';return node.innerHTML;}
      function repStatusBadge(s){return escapeArea(s);}
      function repSevCell(s){return escapeArea(s);}
      window.calls=[];
      const result={data:[{id:'event',status:'Hazardous',notes:'<script>danger</script>',reviewer_name:'Official',changed_at:'2026-10-09T01:00:00Z',hazardous:true}],error:null};
      const chain={select(){return this;},eq(){return this;},order(){return this;},then(resolve){return Promise.resolve(result).then(resolve);}};
      window.EB={supabase:{from(){return chain;}},setReportStatus:async(...args)=>window.calls.push(args)};
      ${reviewCode}
      let ancestor=document.getElementById('rep-modal');while(ancestor){ancestor.style.display='block';ancestor=ancestor.parentElement;}
      viewReport(REPORTS[0].id);
    `,
    });
    assert.deepEqual(errors, []);
    await page.waitForFunction(() =>
      document.getElementById("rep-history").textContent.includes("Official"),
    );
    assert.equal(await page.locator("#rep-review-status option").count(), 4);
    assert.equal(await page.locator("#rep-review-notes").evaluate((node) => node.required), true);
    assert.equal(await page.locator("#rep-history script").count(), 0);
    await page.selectOption("#rep-review-status", "Pending");
    assert.equal(await page.locator("#rep-review-notes").evaluate((node) => node.required), false);
    await page.selectOption("#rep-review-status", "Complied / Resolved");
    await page.fill("#rep-review-notes", "Specialist team cleared the site.");
    await page.click("#rep-review-submit");
    assert.equal(await page.evaluate(() => window.calls[0][1]), "Complied / Resolved");
    assert.equal(await page.evaluate(() => window.calls[0][3]), "2026-10-09T01:00:00Z");
    await page.evaluate(() => viewReport(REPORTS[0].id));
    const dimensions = await page.locator("#rep-modal-body").evaluate((node) => ({
      width: node.clientWidth,
      scrollWidth: node.scrollWidth,
      height: node.getBoundingClientRect().height,
    }));
    assert.ok(
      dimensions.scrollWidth <= dimensions.width + 1,
      `review modal overflow at ${width}px`,
    );
    assert.ok(dimensions.height <= 680 + 1);
  }
  console.log("Report review form/history checks passed at 320, 390, 768 and 1280 pixels.");
} finally {
  await browser.close();
}
