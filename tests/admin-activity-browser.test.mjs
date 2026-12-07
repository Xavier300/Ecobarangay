import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
const html = (await readFile(new URL("../public/admin.html", import.meta.url), "utf8")).replace(
  /<script\b[^>]*>[\s\S]*?<\/script>/gi,
  "",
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
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/admin.html")
      return route.fulfill({
        contentType: "text/html",
        body: html.replace(
          "</body>",
          '<script src="/admin-activity-data.js"></script><script src="/admin-activity.js"></script></body>',
        ),
      });
    if (
      [
        "/admin-activity-data.js",
        "/admin-activity.js",
        "/admin-activity.css",
        "/admin-zones.css",
      ].includes(url.pathname)
    )
      return route.fulfill({
        contentType: url.pathname.endsWith(".css") ? "text/css" : "text/javascript",
        body: await readFile(new URL("../public" + url.pathname, import.meta.url), "utf8"),
      });
    return route.abort();
  });
  await page.addInitScript(() => {
    const admin = "11111111-1111-4111-8111-111111111111",
      resident = "22222222-2222-4222-8222-222222222222";
    const profiles = [
      {
        id: admin,
        full_name: "Admin Maria <img src=x onerror=window.fixture.xss=1>",
        status: "Active",
      },
      { id: resident, full_name: "Resident Juan", status: "Active" },
    ];
    const logs = Array.from({ length: 45 }, (_, i) => ({
      id: `${String(10000000 + i)}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`,
      actor_id: i === 0 ? null : admin,
      category: i % 2 ? "Report" : "User",
      action: i % 2 ? "Report status changed" : "Account disabled",
      level: "INFO",
      created_at: new Date(Date.now() - i * 60000).toISOString(),
      details: {
        record_id: resident,
        before: i % 2 ? "Pending" : "Active",
        after: i % 2 ? "Hazardous" : "Disabled",
        token: "NEVER_RENDER",
        user: "FALSE_ACTOR",
      },
    }));
    window.fixture = { logs, profiles, calls: [], available: false, fail: false };
    window.EB = {
      state: { ready: true, role: "admin", session: { user: { id: admin } }, profile: profiles[0] },
      supabase: {
        auth: { getUser: async () => ({ data: { user: { id: admin } } }) },
        from(table) {
          const call = { table, operations: [] };
          window.fixture.calls.push(call);
          let rows =
            table === "system_logs"
              ? [...logs]
              : table === "profiles"
                ? [...profiles]
                : table === "user_roles"
                  ? [{ user_id: admin, role: window.EB.state.role }]
                  : window.fixture.available
                    ? [{ id: resident }]
                    : [];
          let start = 0,
            end = 999,
            limit;
          const query = {
            select(...args) {
              call.operations.push(["select", ...args]);
              return this;
            },
            eq(key, value) {
              rows = rows.filter((row) => row[key] === value);
              return this;
            },
            in(key, ids) {
              rows = rows.filter((row) => ids.includes(row[key]));
              return this;
            },
            order(...args) {
              call.operations.push(["order", ...args]);
              return this;
            },
            range(a, b) {
              start = a;
              end = b;
              call.operations.push(["range", a, b]);
              return this;
            },
            limit(n) {
              limit = n;
              return this;
            },
            like(key, value) {
              rows = rows.filter((row) => row[key]?.startsWith(value.replace("%", "")));
              return this;
            },
            not(key, operator, value) {
              rows = rows.filter((row) => !row[key]?.startsWith(value.replace("%", "")));
              return this;
            },
            or(value) {
              call.operations.push(["or", value]);
              return this;
            },
            ilike(key, value) {
              rows = rows.filter((row) =>
                row[key]?.toLowerCase().includes(value.replaceAll("%", "").toLowerCase()),
              );
              return this;
            },
            gte() {
              return this;
            },
            lt() {
              return this;
            },
            lte() {
              return this;
            },
            maybeSingle: async () => ({ data: rows[0] || null, error: null }),
            then(resolve, reject) {
              return Promise.resolve({
                data: limit ? rows.slice(0, limit) : rows.slice(start, end + 1),
                count: rows.length,
                error: window.fixture.fail ? { message: "private database error" } : null,
              }).then(resolve, reject);
            },
          };
          return query;
        },
      },
    };
  });
  await page.goto("http://fixture.test/admin.html?view=activity");
  await page.evaluate(() =>
    document
      .querySelectorAll("[data-admin-view]")
      .forEach((section) => (section.hidden = section.dataset.adminView !== "activity")),
  );
  await page.locator("#activity-count").filter({ hasText: "45 results" }).waitFor();
  assert.equal(await page.locator(".activity-card").count(), 20);
  const first = await page.locator(".activity-card").first().innerText();
  assert.match(first, /Unknown actor/);
  assert.match(first, /Resident Juan/);
  assert.ok(!first.includes("FALSE_ACTOR"));
  const second = await page.locator(".activity-card").nth(1).innerText();
  assert.match(second, /Admin Maria/);
  assert.equal(await page.locator("#activity-list img").count(), 0);
  assert.equal(await page.evaluate(() => window.fixture.xss), undefined);
  assert.match(second, /Hazardous/);
  assert.ok(!(await page.locator("#activity-list").innerText()).includes("NEVER_RENDER"));
  await page.locator("#activity-next").click();
  await page.locator("#activity-count").filter({ hasText: "Page 2" }).waitFor();
  const before = await page.locator("#activity-list").innerText();
  await page.evaluate(() => {
    window.fixture.logs.unshift({
      ...window.fixture.logs[0],
      id: "99999999-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    });
    document.dispatchEvent(new CustomEvent("eb:data"));
  });
  assert.equal(await page.locator("#activity-list").innerText(), before);
  assert.equal(await page.locator("#activity-new").isVisible(), true);
  await page.locator("#activity-refresh").click();
  await page.locator("#activity-count").filter({ hasText: "46 results" }).waitFor();
  assert.match(await page.locator("#activity-count").innerText(), /Page 2/);
  await page.locator("#activity-category").selectOption("reports");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await page.locator("#activity-count").filter({ hasText: "22 results" }).waitFor();
  assert.equal(await page.locator(".activity-category").first().innerText(), "Reports");
  await page.getByRole("button", { name: "View Report" }).first().click();
  await page
    .locator("#activity-message")
    .filter({ hasText: "This record is no longer available." })
    .waitFor();
  await page.locator("#activity-size").selectOption("50");
  await page.locator("#activity-count").filter({ hasText: "Page 1" }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll(".activity-card").length === 22);
  const downloadPromise = page.waitForEvent("download");
  await page.locator("#activity-export").click();
  const download = await downloadPromise;
  assert.equal(download.suggestedFilename(), "ecobarangay-activity.csv");
  await page
    .locator("#activity-message")
    .filter({ hasText: "Exported 22 authorized records." })
    .waitFor();
  for (const width of [320, 390, 768, 1280, 1600]) {
    await page.setViewportSize({ width, height: 800 });
    const dimensions = await page.evaluate(() => ({
      width: innerWidth,
      scroll: document.documentElement.scrollWidth,
      right: document.getElementById("activity-panel").getBoundingClientRect().right,
    }));
    assert.ok(dimensions.scroll <= width + 1, `no horizontal overflow at ${width}`);
    assert.ok(dimensions.right <= width + 1);
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  if (process.env.ACTIVITY_SCREENSHOT)
    await page.screenshot({ path: process.env.ACTIVITY_SCREENSHOT, fullPage: false });
  await page.evaluate(() => {
    window.fixture.fail = true;
    document.dispatchEvent(new CustomEvent("eb:data"));
  });
  await page.locator("#activity-refresh").click();
  await page.getByRole("button", { name: "Retry", exact: true }).waitFor();
  assert.ok(
    !(await page.locator("#activity-message").innerText()).includes("private database error"),
  );
  await page.evaluate(() => (window.fixture.fail = false));
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll(".activity-card").length === 22);
  await page.evaluate(() => {
    window.EB.state.role = "resident";
    document.dispatchEvent(new CustomEvent("eb:data"));
  });
  assert.equal(await page.locator(".activity-card").count(), 0);
  assert.match(await page.locator("#activity-message").innerText(), /Admin authorization/);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
