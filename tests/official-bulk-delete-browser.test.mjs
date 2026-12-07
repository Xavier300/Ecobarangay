import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const html = readFileSync(new URL("../public/official.html", import.meta.url), "utf8");
const script = readFileSync(new URL("../public/official-bulk-delete.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../public/official-bulk-delete.css", import.meta.url), "utf8");
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  for (const width of [320, 390, 768, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => route.abort());
    await page.setContent(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""));
    await page.addStyleTag({ content: css });
    await page.addScriptTag({
      content: `
      window.granted=true;window.calls=[];window.fail=false;window.wait=false;
      window.EB={state:{session:{user:{id:'official'}}},hasOfficialPermission:()=>window.granted,
        hydrateAll:async()=>{},deleteOfficialRecords:async(...args)=>{window.calls.push(args);if(window.wait)await new Promise(resolve=>window.finish=resolve);if(window.fail)throw new Error('Protected record');}};
      ${script}
      document.dispatchEvent(new Event('DOMContentLoaded'));
      window.renderFixture=(kind,records)=>{
        const mount=document.getElementById({reports:'rep-tbody',compliance:'comp-body',announcements:'ann-tbody',schedules:'sch-zones'}[kind]);
        mount.innerHTML=kind==='schedules'?records.map(r=>EBBulk.checkbox(kind,r.id,r.eligible!==false)).join(''):records.map(r=>'<tr><td>'+EBBulk.checkbox(kind,r.id,r.eligible!==false)+'</td></tr>').join('');
        EBBulk.sync(kind,records.filter(r=>r.eligible!==false));
      };
      const screen=document.getElementById('a-reports');let ancestor=screen;while(ancestor){ancestor.style.display='block';ancestor=ancestor.parentElement;}
      renderFixture('reports',[{id:'one',label:'Report one'},{id:'two',label:'Report two'},{id:'protected',eligible:false}]);
    `,
    });
    await page.check('[data-bulk-all="reports"]');
    assert.equal(await page.locator("#rep-bulk [data-bulk-count]").textContent(), "2 selected");
    assert.equal(await page.locator('[value="protected"]').isDisabled(), true);
    await page.click('[data-bulk-delete="reports"]');
    assert.match(await page.locator("#bulk-delete-summary").textContent(), /2 selected reports/);
    await page.click("#bulk-delete-cancel");
    assert.equal(await page.evaluate(() => calls.length), 0);
    await page.evaluate(() => renderFixture("reports", [{ id: "two", label: "Report two" }]));
    assert.equal(await page.locator("#rep-bulk [data-bulk-count]").textContent(), "1 selected");
    await page.click('[data-bulk-delete="reports"]');
    await page.evaluate(() => {
      window.fail = true;
    });
    await page.click("#bulk-delete-submit");
    await page.waitForFunction(() =>
      document.getElementById("bulk-delete-error").textContent.includes("Protected record"),
    );
    assert.equal(await page.locator("#bulk-delete-submit").isEnabled(), true);
    assert.equal(await page.locator("#rep-bulk [data-bulk-count]").textContent(), "1 selected");
    await page.evaluate(() => {
      window.fail = false;
      window.wait = true;
    });
    await page.click("#bulk-delete-submit");
    await page.evaluate(() =>
      document
        .getElementById("bulk-delete-form")
        .dispatchEvent(new Event("submit", { cancelable: true })),
    );
    assert.equal(await page.evaluate(() => calls.length), 2);
    assert.equal(await page.locator("#bulk-delete-cancel").isDisabled(), true);
    const dimensions = await page
      .locator("#bulk-delete-dialog")
      .evaluate((node) => ({ width: node.clientWidth, scroll: node.scrollWidth }));
    assert.ok(dimensions.scroll <= dimensions.width + 1, `dialog overflow at ${width}`);
    await page.evaluate(() => window.finish());
    await page.waitForFunction(() => !document.getElementById("bulk-delete-dialog").open);
    assert.equal(await page.locator("#rep-bulk [data-bulk-count]").textContent(), "0 selected");
    for (const kind of ["schedules", "compliance", "announcements"]) {
      await page.evaluate((kind) => {
        renderFixture(kind, [{ id: "record", name: "Zone 1", label: "<script>unsafe</script>" }]);
        const input = document.querySelector('[data-bulk-kind="' + kind + '"]');
        input.checked = true;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        document.querySelector('[data-bulk-delete="' + kind + '"]').click();
      }, kind);
      assert.equal(await page.locator("#bulk-delete-list script").count(), 0);
      assert.equal(
        await page.locator("#bulk-delete-list").textContent(),
        "<script>unsafe</script>",
      );
      await page.click("#bulk-delete-cancel");
    }
    await page.evaluate(() => {
      window.granted = false;
      document.dispatchEvent(new Event("eb:permissions"));
    });
    assert.equal(await page.locator("#rep-bulk").isHidden(), true);
    await page.evaluate(() => {
      window.granted = true;
      EB.state.session.user.id = "other";
      renderFixture("reports", [{ id: "two" }]);
    });
    assert.equal(await page.locator("#rep-bulk [data-bulk-count]").textContent(), "0 selected");
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Bulk selection, permissions, protection, confirmation, retry and responsive checks passed.",
  );
} finally {
  await browser.close();
}
