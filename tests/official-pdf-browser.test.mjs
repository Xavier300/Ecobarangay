import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
const root = new URL("../", import.meta.url);
const html = await readFile(new URL("public/official.html", root), "utf8");
const fn = (name) =>
  html.match(new RegExp("function " + name + "\\([^\\n]*?\\)\\{[\\s\\S]*?\\n}"))[0];
await mkdir(new URL("tmp/official-pdf-tests/", root), { recursive: true });
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://pdf.example.test/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/vendor/fonts/"))
      return route.fulfill({
        status: 200,
        contentType: "font/ttf",
        body: await readFile(new URL("public" + url.pathname, root)),
      });
    return route.fulfill({
      status: 200,
      contentType: "text/html",
      body: '<input id="rf-search"><input id="rf-zone" value="Zone 1"><input id="rf-sev"><input id="wf-search"><input id="wf-zone" value="Zone 1"><input id="wf-status"><input id="cf-search"><input id="cf-zone" value="Zone 1"><input id="cf-status"><input id="an-zone" value="Zone 1"><button id="export" onclick="exportReportsPDF()">Export PDF</button>',
    });
  });
  await page.goto("https://pdf.example.test/official.html");
  for (const file of [
    "public/vendor/pdf/jspdf.umd.min.js",
    "public/vendor/pdf/jspdf.plugin.autotable.min.js",
    "public/official-pdf.js",
  ])
    await page.addScriptTag({ content: await readFile(new URL(file, root), "utf8") });
  await page.addScriptTag({
    content: `
    window.messages=[];window.alert=m=>messages.push(m);window.deny=false;window.calls=0;
    window.EB={prepareOfficialExport:async()=>{calls++;if(deny)throw new Error('Permission denied');return 'fixture-official';},authorizeOfficialExport:async()=>{calls++;if(deny)throw new Error('Permission denied');return 'fixture-official';}};
    const REP_FILTER='Pending';
    const REPORTS=Array.from({length:140},(_,i)=>({id:'report-'+i,reporter:'Fixture Peña '+i,reporterEmail:'fixture@example.test',zone:'Zone 1',location:'Test public location',sev:'High',status:'Pending',date:'2026-10-12',notes:'LONG-TEXT '+('A long waste-related description used only in a test fixture. '.repeat(15))+' END-'+i,officialNotes:'Review note'}));
    REPORTS.push({id:'excluded-record',reporter:'Excluded',zone:'Zone 2',location:'Other',sev:'High',status:'Pending'});
    const COMP=[{id:'form',name:'Fixture Household',zone:'Zone 1',status:'Pending',date:'2026-10-13',ready:true,waste:['Recyc'],notes:'Plastic bottles — 5 items\\nCardboard — 3 items',reviewComment:'Review comment'}];
    const WEEK=[{date:new Date('2026-10-13T12:00:00+08:00'),zoneName:'Zone 1',collector:'Fixture Collector',status:'Scheduled',waste:['Recyc'],time:'6 AM – 8 AM'}];
    const MONTHS=['January','February'];
    function compStatusLabel(s){return s;}
    function analyticsData(){return {year:2026,monthly:[1,2],formsByZone:[{zone:'Zone 1',verified:1,total:2}],activeResidents:[{id:'fixture'}],avgHours:null};}
    function analyticsRows(){return [{id:'fixture',zone:'Zone 1'}];}
    ${["filteredReports", "filteredComp", "filteredWeek", "exportReportsPDF", "exportCompPDF", "exportSchedPDF", "exportAnalyticsPDF"].map(fn).join("\n")}
  `,
  });
  for (const [method, file] of [
    ["exportReportsPDF", "reports"],
    ["exportCompPDF", "compliance"],
    ["exportSchedPDF", "schedules"],
    ["exportAnalyticsPDF", "analytics"],
  ]) {
    await page
      .locator("#export")
      .evaluate((button, method) => button.setAttribute("onclick", method + "()"), method);
    const pending = page.waitForEvent("download");
    await page.locator("#export").click();
    const download = await pending;
    assert.match(download.suggestedFilename(), /^EcoBarangay_.*_\d{4}-\d{2}-\d{2}\.pdf$/);
    await download.saveAs(
      new URL("tmp/official-pdf-tests/" + file + ".pdf", root).pathname.replace(
        /^\/([A-Za-z]:)/,
        "$1",
      ),
    );
    const bytes = await readFile(new URL("tmp/official-pdf-tests/" + file + ".pdf", root));
    assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  }
  await page.evaluate(() => (window.deny = true));
  await page.evaluate(() => exportCompPDF());
  assert.deepEqual(await page.evaluate(() => messages), ["Permission denied"]);
  assert.deepEqual(errors, []);
  console.log(
    "Four real PDF downloads, local Unicode fonts, long-table fixture and denied-export feedback pass.",
  );
} finally {
  await browser.close();
}
