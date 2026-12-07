import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const root = new URL("../public/", import.meta.url);
const html = await readFile(new URL("admin.html", root), "utf8");
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage();
  await page.route("**/*", (route) => route.abort());
  await page.route("http://portal.test/admin.html*", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Admin route fixture</title>" }),
  );
  await page.goto("http://portal.test/admin.html");
  const css = await Promise.all(
    ["admin-attention.css", "portal-theme.css"].map((file) =>
      readFile(new URL(file, root), "utf8"),
    ),
  );
  await page.setContent(
    html
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace("</head>", `<style>${css.join("\n")}</style></head>`),
  );
  await page.evaluate(() => {
    window.EB = { state: { role: "admin", session: { user: { id: "admin-fixture" } } } };
    window.EBAttentionData = {
      categories: { schedules: "Schedules", reports: "Reports" },
      model: (data) => data,
    };
    window.headerFixture = { refreshes: 0 };
  });
  await page.addScriptTag({
    content: html.slice(
      html.indexOf("  const menuButtons ="),
      html.indexOf("  for (const id of ['user-search'"),
    ),
  });
  await page.addScriptTag({ content: await readFile(new URL("admin-attention.js", root), "utf8") });
  await page.addScriptTag({ content: await readFile(new URL("official-ui.js", root), "utf8") });
  await page.evaluate(() => {
    window.EBAdminAttention.init(() => {
      window.headerFixture.refreshes++;
    });
    window.headerFixture.data = {
      total: 4,
      critical: 1,
      counts: { reports: 3, schedules: 1 },
      records: Array.from({ length: 4 }, (_, i) => ({
        id: `report:${i}`,
        title: i === 0 ? "Hazardous <img src=x> report" : `Issue ${i}`,
        priority: i === 0 ? "Critical" : "High",
        category: "reports",
        zone: "Zone 2",
        description: "Review required",
        details: [],
        actions: [],
      })),
    };
    window.EBAdminAttention.update(window.headerFixture.data);
  });
  assert.equal(await page.locator(".notification-preview").count(), 3);
  assert.match(await page.locator("#notifications-summary").innerText(), /4 open issues/);
  assert.equal(await page.locator(".notification-preview img").count(), 0);
  assert.match(await page.locator("#notifications-status").innerText(), /Updated.*Philippine time/);
  await page.locator("#notifications-button").click();
  assert.equal(
    await page
      .locator(".notification-preview")
      .first()
      .evaluate((el) => el === document.activeElement),
    true,
  );
  await page.keyboard.press("Escape");
  assert.equal(
    await page.locator("#notifications-button").evaluate((el) => el === document.activeElement),
    true,
  );
  await page.locator("#settings-button").click();
  for (const view of ["users", "zones", "invitations"])
    assert.equal(
      await page.locator(`#settings-menu a[href="/admin.html?view=${view}"]`).count(),
      1,
    );
  await page.keyboard.press("Escape");
  await page.locator("#notifications-button").click();
  await page.locator("#notifications-refresh").click();
  assert.equal(await page.evaluate(() => window.headerFixture.refreshes), 1);
  await page.evaluate(() => window.EBAdminAttention.begin());
  assert.equal(await page.locator("#notifications-refresh").isDisabled(), true);
  await page.evaluate(() => window.EBAdminAttention.fail());
  assert.equal(await page.locator(".notification-preview").count(), 0);
  assert.equal(await page.locator("#attention-bell-count").isVisible(), false);
  assert.match(await page.locator("#notifications-refresh").innerText(), /Retry/);
  await page.evaluate(() =>
    window.EBAdminAttention.update({ total: 0, critical: 0, counts: {}, records: [] }),
  );
  assert.match(await page.locator("#notifications-summary").innerText(), /All caught up/);
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), theme);
      const bounds = await page.locator("#notifications-menu").boundingBox();
      assert.ok(
        bounds.x >= 0 && bounds.x + bounds.width <= width,
        `${width} ${theme} dropdown fits`,
      );
    }
  }
  await page.keyboard.press("Escape");
  await page.context().setOffline(true);
  await page.waitForFunction(() => document.getElementById("official-live-label").textContent.includes("Offline"));
  await page.context().setOffline(false);
  await page.waitForFunction(() => document.getElementById("official-live-label").textContent.includes("Online"));
  await page.evaluate(() => { window.EB.state.role = "resident"; });
  await page.locator("#official-command-trigger").click();
  assert.equal(await page.locator("#official-command-dialog").isVisible(), false);
  await page.evaluate(() => { window.EB.state.role = "admin"; });
  await page.keyboard.press("Control+k");
  const search = page.locator("#official-command-input");
  assert.equal(await search.evaluate((node) => node === document.activeElement), true);
  await search.fill("activity");
  assert.equal(await page.locator("#official-command-results").getByRole("option").count(), 1);
  await Promise.all([
    page.waitForURL("http://portal.test/admin.html?view=activity"),
    search.press("Enter"),
  ]);
  console.log(
    "Admin header: previews, safe text, category routes, refresh/retry/empty states, keyboard and six-width dropdowns passed.",
  );
} finally {
  await browser.close();
}
