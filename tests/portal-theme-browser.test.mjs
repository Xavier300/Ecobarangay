import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const root = new URL("../public/", import.meta.url);
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const context = await browser.newContext();
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://portal.test") return route.abort();
    try {
      let body = await readFile(new URL(url.pathname.slice(1), root), "utf8");
      if (url.pathname.endsWith(".html")) {
        body = body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (tag) =>
          tag.includes("/portal-theme.js") ? tag : "",
        );
      } else if (!url.pathname.endsWith(".css") && url.pathname !== "/portal-theme.js") {
        return route.abort();
      }
      return route.fulfill({
        body,
        contentType: url.pathname.endsWith(".css")
          ? "text/css"
          : url.pathname.endsWith(".js")
            ? "text/javascript"
            : "text/html",
      });
    } catch {
      return route.abort();
    }
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const waitForTheme = (tab, theme) =>
    tab.waitForFunction((value) => document.documentElement.dataset.theme === value, theme);
  for (const portal of ["admin", "official"]) {
    for (const width of [320, 390, 768, 1024, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`http://portal.test/${portal}.html`);
      if (portal === "admin")
        await page.evaluate(() => {
          document.querySelectorAll("[data-admin-view]").forEach((el) => {
            el.hidden = el.dataset.adminView !== "dashboard";
          });
        });
      assert.equal(await page.locator(".portal-theme").count(), 1);
      for (const theme of ["light", "dark"]) {
        await page
          .getByRole("button", {
            name: `${theme === "light" ? "Light" : "Dark"} theme`,
            exact: true,
          })
          .click();
        await waitForTheme(page, theme);
        assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
        assert.equal(
          await page.locator(`[data-theme-choice="${theme}"]`).getAttribute("aria-pressed"),
          "true",
        );
        const metrics = await page.evaluate(() => {
          const toggle = document.querySelector(".portal-theme").getBoundingClientRect();
          const panel = document.querySelector(".stat,.a-stat");
          return {
            overflow: document.documentElement.scrollWidth > innerWidth,
            right: toggle.right,
            viewport: innerWidth,
            surface: getComputedStyle(panel).backgroundColor,
          };
        });
        assert.equal(metrics.overflow, false, `${portal} ${width} ${theme} overflow`);
        assert.ok(metrics.right <= metrics.viewport, "toggle must fit inside header");
        assert.equal(metrics.surface, theme === "dark" ? "rgb(25, 42, 33)" : "rgb(255, 255, 255)");
      }
      await page.reload();
      assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
      await page.getByRole("button", { name: "Light theme", exact: true }).focus();
      await page.keyboard.press("Enter");
      await waitForTheme(page, "light");
      assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
      console.log(`${portal}: ${width}px light/dark, persistence, keyboard, overflow passed`);
    }
  }
  await page.getByRole("button", { name: "Dark theme", exact: true }).click();
  await waitForTheme(page, "dark");
  // Render the real shared selection toolbar, including its initial disabled state.
  await page.evaluate(() => {
    window.EB = {
      state: { session: { user: { id: "theme-fixture" } } },
      hasOfficialPermission: () => true,
    };
  });
  await page.addScriptTag({
    content: await readFile(new URL("official-bulk-delete.js", root), "utf8"),
  });
  await page.evaluate(() => {
    document.querySelectorAll(".a-section").forEach((section) => {
      section.classList.toggle("show", section.id === "a-announcements");
    });
    window.EBBulk.sync("announcements", [{ id: "theme-record", label: "Theme record" }]);
    document.getElementById("bulk-delete-summary").textContent = "Confirm selected records";
    document.getElementById("bulk-delete-error").textContent = "Could not delete records";
    document.getElementById("bulk-delete-dialog").showModal();
  });
  const contrast = await page.evaluate(() => {
    const luminance = (color) => {
      const rgb = color
        .match(/[\d.]+/g)
        .slice(0, 3)
        .map(Number)
        .map((n) => {
          n /= 255;
          return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
        });
      return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    };
    return [
      ".official-bulk-toolbar label",
      ".official-bulk-toolbar [data-bulk-count]",
      ".official-bulk-toolbar small",
      ".official-bulk-toolbar [data-bulk-clear]",
      ".official-bulk-toolbar [data-bulk-delete]",
      "#bulk-delete-summary",
      "#bulk-delete-error",
      "#ann-view-all",
    ].map((selector) => {
      const node = document.querySelector(selector);
      const foreground = luminance(getComputedStyle(node).color);
      let parent = node;
      while (getComputedStyle(parent).backgroundColor === "rgba(0, 0, 0, 0)") {
        parent = parent.parentElement;
      }
      const background = luminance(getComputedStyle(parent).backgroundColor);
      return {
        selector,
        ratio:
          (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
      };
    });
  });
  for (const result of contrast) {
    assert.ok(result.ratio >= 4.5, `${result.selector}: contrast ${result.ratio}`);
  }
  console.log(
    "Official selection labels, helper text, disabled buttons, dialog and View All: contrast >= 4.5:1",
  );
  await page.evaluate(() => document.getElementById("bulk-delete-dialog").close());
  for (const portal of ["admin", "official"]) {
    await page.goto(`http://portal.test/${portal}.html`);
    await page.getByRole("button", { name: "Dark theme", exact: true }).click();
    await waitForTheme(page, "dark");
    await page.evaluate(() => {
      const fixture = document.createElement("div");
      fixture.id = "hover-fixture";
      fixture.style.cssText =
        "position:fixed;top:200px;left:20px;z-index:99999;background:var(--card);padding:20px";
      fixture.innerHTML =
        '<table class="a-table"><tbody><tr><td>Readable hovered record</td></tr></tbody></table><div class="official-command-results"><button>Highlighted command <small>Metadata</small></button></div><div class="admin-quick-menu" style="position:static;display:block"><button>Quick action</button></div>';
      document.body.append(fixture);
    });
    for (const selector of ["td", ".official-command-results button", ".admin-quick-menu button"]) {
      const target = page.locator(`#hover-fixture ${selector}`);
      await target.hover();
      await page.waitForTimeout(250);
      const colors = await target.evaluate((el) => {
        const style = getComputedStyle(el);
        const selected = getComputedStyle(el, "::selection");
        return {
          background: style.backgroundColor,
          color: style.color,
          selectedBackground: selected.backgroundColor,
          selectedColor: selected.color,
        };
      });
      assert.equal(colors.background, selector === "td" ? "rgb(34, 60, 44)" : "rgb(36, 75, 53)");
      assert.equal(colors.selectedBackground, "rgb(183, 228, 199)");
      assert.equal(colors.selectedColor, "rgb(16, 29, 23)");
      if (selector !== "td") {
        assert.equal(colors.color, "rgb(236, 245, 239)");
        await target.focus();
        await page.keyboard.press("Tab");
        await page.keyboard.press("Shift+Tab");
        assert.equal(
          await target.evaluate((el) => getComputedStyle(el).backgroundColor),
          "rgb(36, 75, 53)",
        );
      }
    }
    console.log(`${portal}: dark table hover, menu highlights, focus and text selection pass`);
  }
  const other = await context.newPage();
  await page.goto("http://portal.test/admin.html");
  await page.getByRole("button", { name: "Dark theme", exact: true }).click();
  await waitForTheme(page, "dark");
  await page.evaluate(() => {
    const fixture = document.createElement("section");
    fixture.id = "admin-contrast-fixture";
    fixture.className = "panel";
    fixture.innerHTML = `
      <div class="attention-record"><h4>Needs attention</h4><p class="attention-meta">Zone metadata</p><dl><dt>Reason</dt><dd>Unassigned collector</dd></dl><span class="attention-priority">Normal</span><span class="attention-priority high">High</span><span class="attention-priority critical">Critical</span><a class="attention-action" href="#">Review issue</a></div>
      <div class="activity-card"><label class="activity-filters">Filter label<input placeholder="Search activity"></label><p class="activity-description">Activity description</p><time>Today</time><dl class="activity-details"><dt>Actor</dt><dd>Administrator</dd></dl><span class="activity-category">User</span></div>
      <div class="invitation-review"><h4>Invitation review</h4><dl><dt>Email</dt><dd>official@example.test</dd></dl></div>
      <div class="invite-confirm"><h4>Confirm invitation</h4><dl><dt>Role</dt><dd>Official</dd></dl><p role="alert">Request error</p></div>
      <div class="invite-result"><dl><dt>Result</dt><dd>Invitation sent</dd></dl></div>
      <div class="permission-card"><h4>Permissions</h4><div class="permission-grid"><label>Manage reports</label></div></div>
      <table><tbody><tr><td>Resident <small>resident@example.test</small><span class="badge">Resident</span><span class="badge admin">Admin</span><span class="badge collector">Collector</span><span class="badge disabled">Disabled</span><button class="account-action">Edit</button><button class="account-action danger">Suspend</button></td></tr></tbody></table>
      <div class="zones-details"><span class="zones-unavailable">Unavailable</span><div class="zones-resident-stats"><span>Residents</span></div><span class="zones-badge inactive">Inactive</span><button class="zones-count-button">View residents</button></div>
      <div class="activity-state">No activity</div><div class="activity-new">New activity available</div><div class="zones-integrity">Catalog warning</div><div class="zones-error">Zone error</div><p class="invite-field-error">Invalid email</p><div class="admin-quick-menu" style="position:static;display:block"><button>Manage users</button></div>`;
    document.querySelector("main").append(fixture);
  });
  const adminContrast = await page.evaluate(() => {
    const luminance = (color) => {
      const channels = color
        .match(/[\d.]+/g)
        .slice(0, 3)
        .map(Number)
        .map((n) => {
          n /= 255;
          return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
        });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    };
    return [...document.querySelectorAll("#admin-contrast-fixture *")]
      .filter((node) =>
        [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim()),
      )
      .map((node) => {
        let surface = node;
        while (getComputedStyle(surface).backgroundColor === "rgba(0, 0, 0, 0)")
          surface = surface.parentElement;
        const text = luminance(getComputedStyle(node).color);
        const background = luminance(getComputedStyle(surface).backgroundColor);
        return {
          selector: node.className || node.tagName,
          ratio: (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05),
        };
      });
  });
  for (const result of adminContrast)
    assert.ok(result.ratio >= 4.5, `Admin ${result.selector}: contrast ${result.ratio}`);
  console.log(
    `Admin ${adminContrast.length} text pairs: dashboard/module/dialog contrast >= 4.5:1`,
  );
  await other.goto("http://portal.test/admin.html");
  assert.equal(await other.locator("html").getAttribute("data-theme"), "dark");
  await other.getByRole("button", { name: "Light theme", exact: true }).click();
  await page.waitForFunction(() => document.documentElement.dataset.theme === "light");

  await page.bringToFront();
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      const motion = start(update);
      window.themeMotionReady = motion.ready;
      window.themeMotionFinished = motion.finished;
      return motion;
    };
  });
  await page.getByRole("button", { name: "Dark theme", exact: true }).click();
  await page.evaluate(() => window.themeMotionReady);
  assert.ok(await page.evaluate(() => document.getAnimations().some(
    (animation) => animation.effect?.pseudoElement === "::view-transition-new(root)",
  )), "theme switch should animate the new view");
  await page.evaluate(() => window.themeMotionFinished);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    window.themeMotionReady = null;
    document.querySelector('[data-theme-choice="light"]').click();
  });
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  assert.equal(await page.evaluate(() => window.themeMotionReady), null);
  assert.deepEqual(errors, []);
  const blocked = await browser.newContext();
  await blocked.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("blocked");
      },
    });
  });
  await blocked.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/portal-theme.js")
      return route.fulfill({
        body: await readFile(new URL("portal-theme.js", root), "utf8"),
        contentType: "text/javascript",
      });
    return route.fulfill({
      body: '<script src="/portal-theme.js"></script><button data-theme-choice="dark">Dark</button>',
      contentType: "text/html",
    });
  });
  const restricted = await blocked.newPage();
  await restricted.goto("http://restricted.test/");
  await restricted.getByRole("button", { name: "Dark" }).click();
  await waitForTheme(restricted, "dark");
  assert.equal(await restricted.locator("html").getAttribute("data-theme"), "dark");
} finally {
  await browser.close();
}
