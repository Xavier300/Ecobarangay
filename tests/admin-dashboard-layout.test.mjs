import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const root = new URL("../public/", import.meta.url);
const html = await readFile(new URL("admin.html", root), "utf8");
const css = (
  await Promise.all(
    ["admin-zones.css", "admin-activity.css", "admin-attention.css", "admin-invitations.css"].map(
      (file) => readFile(new URL(file, root), "utf8"),
    ),
  )
).join("\n");
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage();
  await page.route("**/*", (route) => route.abort());
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.setContent(
      html
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
        .replace("</head>", `<style>${css}</style></head>`),
    );
    await page.evaluate(() => {
      document.querySelectorAll("[data-admin-view]").forEach((el) => {
        el.hidden = el.dataset.adminView !== "dashboard";
      });
      document.getElementById("feedback").hidden = true;
      document.getElementById("admin-quick-action").hidden = false;
      document.getElementById("dashboard-primary").hidden = false;
    });
    const dimensions = await page.evaluate(() => {
      const rect = (el) => {
        const r = el.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right };
      };
      const grid = document.querySelector(".dashboard-grid");
      return {
        viewport: innerWidth,
        overflow: document.documentElement.scrollWidth > innerWidth,
        grid: rect(grid),
        operations: rect(document.getElementById("operations-title").closest("section")),
        activity: rect(document.getElementById("logs-title").closest("section")),
        stat: rect(document.querySelector(".stat")),
        quickVisible:
          getComputedStyle(document.getElementById("admin-quick-action")).display !== "none",
        bottomPadding: parseFloat(getComputedStyle(document.querySelector("main")).paddingBottom),
      };
    });
    assert.equal(dimensions.overflow, false, `${width}px must not overflow`);
    assert.ok(dimensions.stat.height <= 120, `${width}px statistics must be compact`);
    assert.ok(dimensions.operations.height < 410, `${width}px operations must be compact`);
    if (width >= 1024) {
      assert.ok(Math.abs(dimensions.operations.y - dimensions.activity.y) < 1);
      assert.ok(Math.abs(dimensions.activity.right - dimensions.grid.right) < 1);
      assert.ok(Math.abs(dimensions.operations.width / dimensions.activity.width - 1.5) < 0.02);
      assert.equal(dimensions.quickVisible, false);
      assert.equal(dimensions.bottomPadding, 32);
    } else {
      assert.ok(dimensions.activity.y > dimensions.operations.y);
      assert.ok(Math.abs(dimensions.activity.width - dimensions.grid.width) < 1);
      assert.equal(dimensions.quickVisible, true);
      assert.ok(dimensions.bottomPadding >= 88);
    }
    for (const href of ["users", "zones"]) {
      assert.equal(
        await page.locator(`.dashboard-shortcuts a[href="/admin.html?view=${href}"]`).count(),
        1,
      );
    }
    assert.equal(
      await page
        .locator('[data-admin-view="dashboard"] a[href="/admin.html?view=invitations"]')
        .count(),
      1,
    );
    assert.equal(await page.locator("#dashboard-primary").isVisible(), true);
    assert.equal(
      await page.locator('.dashboard-activity a[href="/admin.html?view=activity"]').count(),
      1,
    );
    await page.evaluate(() => {
      document.getElementById("welcome").textContent =
        "Signed in as " + "LongAccountName".repeat(20);
      document.querySelectorAll(".operation-badge").forEach((badge) => {
        badge.hidden = false;
      });
      const logs = document.getElementById("logs-body");
      logs.replaceChildren();
      for (let i = 0; i < 8; i++) {
        const item = document.createElement("div");
        item.className = "log";
        const title = document.createElement("strong");
        title.textContent = "Account permission updated " + "LongReference".repeat(15);
        const meta = document.createElement("small");
        meta.textContent = "Administrator · October 10, 2026 · 3:00 PM";
        item.append(title, meta);
        logs.append(item);
      }
    });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await page.locator(".dashboard-shortcuts a").first().focus();
    assert.equal(
      await page
        .locator(".dashboard-shortcuts a")
        .first()
        .evaluate((el) => el === document.activeElement),
      true,
    );
    console.log(JSON.stringify(dimensions));
    await page.screenshot({
      path: `D:/Downloads/Capstone/tmp/admin-dashboard-${width}.png`,
      fullPage: true,
    });
  }
  console.log(
    "Admin dashboard: six widths, 60/40 columns, compact rows, long content, focus and links pass.",
  );
} finally {
  await browser.close();
}
