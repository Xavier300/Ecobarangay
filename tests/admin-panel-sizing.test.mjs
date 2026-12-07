import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const html = (await readFile(new URL("../public/admin.html", import.meta.url), "utf8")).replace(
  /<script\b[^>]*>[\s\S]*?<\/script>/gi,
  "",
);
const zonesCss = await readFile(new URL("../public/admin-zones.css", import.meta.url), "utf8");
const invitationsCss = await readFile(
  new URL("../public/admin-invitations.css", import.meta.url),
  "utf8",
);
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});

try {
  const page = await browser.newPage();
  await page.route("**/*", (route) => route.abort());
  for (const width of [320, 390, 768, 1280, 1600, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    await page.setContent(
      html.replace("</head>", `<style>${zonesCss}${invitationsCss}</style></head>`),
    );
    for (const view of ["zones", "invitations", "activity", "attention"]) {
      const dimensions = await page.evaluate((view) => {
        document.querySelectorAll("[data-admin-view]").forEach((section) => {
          section.hidden = section.dataset.adminView !== view;
        });
        const panel = document.querySelector(`.admin-view-panel[data-admin-view="${view}"]`);
        const main = document.querySelector("main");
        const form = panel.querySelector("form");
        const { width: panelWidth, right: panelRight } = panel.getBoundingClientRect();
        return {
          panelWidth,
          availableWidth:
            main.clientWidth -
            parseFloat(getComputedStyle(main).paddingLeft) -
            parseFloat(getComputedStyle(main).paddingRight),
          formWidth: form?.getBoundingClientRect().width || 0,
          fieldWidth: form?.querySelector("input")?.getBoundingClientRect().width || 0,
          panelRight,
          viewportWidth: innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
        };
      }, view);
      assert.ok(
        Math.abs(dimensions.panelWidth - dimensions.availableWidth) < 2,
        `${view} must fill the workspace at ${width}px`,
      );
      assert.ok(
        (view === "invitations" ? dimensions.fieldWidth : dimensions.formWidth) <= 640,
        `${view} fields must remain readable at ${width}px`,
      );
      assert.ok(
        dimensions.panelRight <= dimensions.viewportWidth + 1,
        `${view} panel must fit the viewport at ${width}px`,
      );
      assert.ok(
        dimensions.scrollWidth <= dimensions.viewportWidth + 1,
        `${view} must not cause horizontal scrolling at ${width}px`,
      );
    }
  }
} finally {
  await browser.close();
}
