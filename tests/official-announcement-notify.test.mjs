import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const html = readFileSync(new URL("../public/official.html", import.meta.url), "utf8");
const source = readFileSync(
  new URL("../public/official-announcement-notify.js", import.meta.url),
  "utf8",
);
const css = readFileSync(new URL("../public/official-bulk-delete.css", import.meta.url), "utf8");
assert.match(html, /a\.status==='Published'[^\n]+notifyAnn/);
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
    await page.route("https://example.test/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/html",
        body: html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ""),
      }),
    );
    await page.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
    await page.goto("https://example.test/official.html");
    await page.addStyleTag({ content: css });
    await page.addScriptTag({
      content: `
      window.granted=true;window.fail=false;window.wait=false;window.calls=[];
      const ANNOUNCEMENTS=[{id:'notice',title:'<script>unsafe</script>',type:'Zone: Zone 1',status:'Published'},{id:'draft',status:'Scheduled'}];
      window.EB={state:{session:{user:{id:'official'}}},hasOfficialPermission:()=>window.granted,
        notifyAnnouncement:async(...args)=>{calls.push(args);if(window.wait)await new Promise(resolve=>window.finish=resolve);if(window.fail)throw new Error('Network lost');return {eligible_accounts:3,registered_accounts:2,jobs_queued:3,already_accepted:false};}};
      ${source}
      document.dispatchEvent(new Event('DOMContentLoaded'));
    `,
    });
    await page.evaluate(() => notifyAnn("draft"));
    assert.equal(await page.locator("#ann-notify-dialog").evaluate((n) => n.open), false);
    await page.evaluate(() => notifyAnn("notice"));
    assert.equal(await page.locator("#ann-notify-summary script").count(), 0);
    assert.match(
      await page.locator("#ann-notify-audience").textContent(),
      /Collectors are excluded/,
    );
    await page.click("#ann-notify-cancel");
    assert.equal(await page.evaluate(() => calls.length), 0);
    await page.evaluate(() => {
      window.fail = true;
      notifyAnn("notice");
    });
    await page.click("#ann-notify-submit");
    await page.waitForFunction(() =>
      document.getElementById("ann-notify-result").textContent.includes("Network lost"),
    );
    const original = await page.evaluate(() => calls[0][1]);
    await page.click("#ann-notify-cancel");
    await page.evaluate(() => {
      window.fail = false;
      window.wait = true;
      notifyAnn("notice");
    });
    await page.click("#ann-notify-submit");
    await page.evaluate(() =>
      document
        .getElementById("ann-notify-form")
        .dispatchEvent(new Event("submit", { cancelable: true })),
    );
    assert.equal(await page.evaluate(() => calls.length), 2);
    assert.equal(await page.evaluate(() => calls[1][1]), original);
    assert.equal(await page.locator("#ann-notify-cancel").isDisabled(), true);
    const size = await page
      .locator("#ann-notify-dialog")
      .evaluate((n) => ({ width: n.clientWidth, scroll: n.scrollWidth }));
    assert.ok(size.scroll <= size.width + 1, `dialog overflow at ${width}`);
    await page.evaluate(() => window.finish());
    await page.waitForFunction(() =>
      document.getElementById("ann-notify-result").textContent.includes("3 push jobs"),
    );
    assert.match(
      await page.locator("#ann-notify-result").textContent(),
      /Delivery and reads are not confirmed/,
    );
    await page.click("#ann-notify-cancel");
    await page.evaluate(() => {
      window.wait = false;
      notifyAnn("notice");
    });
    await page.click("#ann-notify-submit");
    await page.waitForFunction(() => document.getElementById("ann-notify-submit").hidden);
    assert.notEqual(await page.evaluate(() => calls[2][1]), original);
    await page.click("#ann-notify-cancel");
    await page.evaluate(() => {
      notifyAnn("notice");
      window.granted = false;
      document.dispatchEvent(new Event("eb:permissions"));
    });
    assert.equal(await page.locator("#ann-notify-submit").isDisabled(), true);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Announcement Notify confirmation, safe text, permissions, retries and responsive checks passed.",
  );
} finally {
  await browser.close();
}
