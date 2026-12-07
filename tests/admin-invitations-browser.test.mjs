import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "playwright-core";

const html = readFileSync(new URL("../public/admin.html", import.meta.url), "utf8").replace(
  /<script\b[^>]*>[\s\S]*?<\/script>/gi,
  "",
);
const css = readFileSync(new URL("../public/admin-invitations.css", import.meta.url), "utf8");
const js = readFileSync(new URL("../public/admin-invitations.js", import.meta.url), "utf8");
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } }),
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document"
      ? route.fulfill({
          contentType: "text/html",
          body: html.replace("</head>", `<style>${css}</style></head>`),
        })
      : route.abort(),
  );
  async function open(legacy = false) {
    await page.goto("https://ecobarangay.test/admin.html?view=invitations");
    await page.evaluate(
      ({ legacy }) => {
        document
          .querySelectorAll("[data-admin-view]")
          .forEach((node) => (node.hidden = node.dataset.adminView !== "invitations"));
        const id = "00000000-0000-4000-8000-000000000001";
        const labels = {
          "reports.view": "View Reports",
          "schedules.view": "View Schedules",
          "announcements.view": "View Announcements",
          "compliance.view": "View Compliance Forms",
          "residents.view": "View Residents",
          "analytics.view": "View Analytics",
          "cctv.view": "View CCTV",
        };
        const templates = {
          barangay_official: Object.keys(labels).filter((key) => key !== "cctv.view"),
          secretary: ["reports.view", "announcements.view", "residents.view", "compliance.view"],
          waste_coordinator: [
            "schedules.view",
            "compliance.view",
            "reports.view",
            "analytics.view",
          ],
          cctv_operator: ["cctv.view", "reports.view"],
          other: [],
        };
        window.inviteFixture = { calls: [], mode: "success", labels, templates };
        window.EB = {
          state: {
            ready: true,
            role: "admin",
            profile: { status: "Active" },
            session: { user: { id } },
          },
          supabase: {
            from: () => ({
              select() {
                return this;
              },
              eq: async () => ({ data: [{ role: "admin" }], error: null }),
            }),
            functions: {
              invoke: async (name, options) => {
                if (options.method === "GET")
                  return legacy
                    ? { error: { context: { status: 405 } } }
                    : { data: { ok: true, permission_policy: "fixed-position-v1", templates } };
                window.inviteFixture.calls.push(structuredClone(options.body));
                await new Promise((resolve) => setTimeout(resolve, 80));
                if (window.inviteFixture.mode === "error")
                  return {
                    error: {
                      context: {
                        status: 503,
                        json: async () => ({
                          code: "CONFIGURATION_FAILED",
                          error: "SECRET-details",
                        }),
                      },
                    },
                  };
                return {
                  data: {
                    ok: true,
                    account_id: "00000000-0000-4000-8000-000000000002",
                    initial_permissions:
                      options.body.role === "official" ? templates[options.body.position] : [],
                  },
                };
              },
            },
          },
        };
        window.EBActivityData = {
          authorize: async () => id,
          validId: (value) => /^[0-9a-f-]{36}$/.test(value || ""),
        };
      },
      { legacy },
    );
    await page.addScriptTag({ content: js });
    await page.evaluate(() =>
      window.EBAdminInvitations({
        templates: window.inviteFixture.templates,
        labels: window.inviteFixture.labels,
        refresh: async () => {},
      }),
    );
    await page.waitForTimeout(30);
  }
  async function fill(email, role = "collector", position = "waste_coordinator") {
    await page.locator("#invite-email").fill(email);
    await page.locator("#invite-confirm-email").fill(email.trim().toLowerCase());
    await page.locator("#invite-role").selectOption(role);
    if (role === "official") await page.locator("#invite-position").selectOption(position);
  }
  await open();
  assert.equal(await page.locator("#invite-position-field").isVisible(), false);
  await fill("  Official@Example.test  ", "official");
  assert.match(await page.locator("#invite-access-policy").textContent(), /backend-defined/);
  assert.equal(await page.locator("#invite-access-list li").count(), 4);
  await page.locator("#invite-confirm-email").fill("wrong@example.test");
  await page.locator("#invite-submit").click();
  assert.match(await page.locator("#invite-confirm-email-error").textContent(), /do not match/);
  await page.locator("#invite-confirm-email").fill("official@example.test");
  await page.locator("#invite-submit").click();
  assert.match(
    await page.locator("#invite-confirm-summary").textContent(),
    /official@example.test/,
  );
  await page.locator("#invite-confirm-send").click();
  assert.match(await page.locator("#invite-confirm-error").textContent(), /authorized/);
  assert.equal(await page.evaluate(() => window.inviteFixture.calls.length), 0);
  await page.locator("#invite-confirm-back").click();
  assert.equal(await page.locator("#invite-role").inputValue(), "official");
  await page.locator("#invite-submit").click();
  await page.locator("#invite-ack").check();
  await page.locator("#invite-confirm-send").evaluate((node) => {
    node.click();
    node.click();
  });
  await page.waitForTimeout(140);
  assert.equal(await page.evaluate(() => window.inviteFixture.calls.length), 1);
  assert.equal(
    await page.evaluate(() => window.inviteFixture.calls[0].email),
    "official@example.test",
  );
  assert.equal(await page.locator("#invite-position-field").isVisible(), false);
  assert.equal(await page.locator("#invite-access-section").isVisible(), false);
  assert.equal(await page.locator("#invite-role").inputValue(), "collector");
  assert.match(
    await page.locator("#invite-result-message").textContent(),
    /delivery and setup completion are not confirmed/,
  );
  assert.match(
    await page.locator("#invite-user-management").getAttribute("href"),
    /account=00000000/,
  );
  await page.locator("#invite-another").click();
  await fill("collector@example.test");
  await page.locator("#invite-submit").click();
  assert.equal(await page.locator("#invite-ack-field").isVisible(), false);
  await page.locator("#invite-confirm-send").click();
  await page.waitForTimeout(140);
  assert.equal(await page.locator("#invite-collection-management").isVisible(), true);
  assert.match(
    await page.locator("#invite-collection-management").getAttribute("href"),
    /module=schedules/,
  );
  await open(true);
  await fill("legacy@example.test", "official");
  assert.match(await page.locator("#invite-access-policy").textContent(), /not verified/);
  await open();
  await fill("failure@example.test");
  await page.evaluate(() => (window.inviteFixture.mode = "error"));
  await page.locator("#invite-submit").click();
  await page.locator("#invite-confirm-send").click();
  await page.waitForTimeout(140);
  assert.match(await page.locator("#invite-request-error").textContent(), /configuration failed/);
  assert.ok(!(await page.locator("body").textContent()).includes("SECRET-details"));
  await open();
  await fill("failure@example.test");
  await page.locator("#invite-submit").click();
  assert.match(await page.locator("#invite-request-error").textContent(), /uncertain invitation/);
  assert.equal(await page.evaluate(() => window.inviteFixture.calls.length), 0);
  await fill("disabled@example.test");
  await page.evaluate(() => (window.EB.state.profile.status = "Disabled"));
  await page.locator("#invite-submit").click();
  await page.locator("#invite-confirm-send").click();
  await page.waitForTimeout(30);
  assert.equal(await page.evaluate(() => window.inviteFixture.calls.length), 0);
  assert.match(await page.locator("#invite-request-error").textContent(), /not authorized/);
  await open();
  await fill("responsive@example.test", "official");
  for (const width of [320, 390, 768, 1280, 1600, 1920]) {
    await page.setViewportSize({ width, height: 950 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      `no overflow at ${width}`,
    );
    await page.locator("#invite-submit").click();
    assert.ok(
      await page.evaluate(
        () =>
          document.querySelector("#invite-confirm").getBoundingClientRect().right <= innerWidth + 1,
      ),
    );
    await page.locator("#invite-confirm-back").click();
  }
  await page.setViewportSize({ width: 1600, height: 950 });
  mkdirSync("tmp", { recursive: true });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "tmp/admin-invitations-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "tmp/admin-invitations-mobile.png", fullPage: true });
  assert.deepEqual(errors, []);
  console.log(
    "Invitation UI: confirmation, truthful preview, reset, failures, reload guards, disabled Admin, responsive layout passed.",
  );
} finally {
  await browser.close();
}
