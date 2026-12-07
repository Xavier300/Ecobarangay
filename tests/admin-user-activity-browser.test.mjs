import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";

const html = readFileSync(new URL("../public/admin.html", import.meta.url), "utf8");
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  for (const width of [390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 800 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const admin = "00000000-0000-4000-8000-000000000001";
    await page.route("https://activity.test/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/admin.html") return route.fulfill({ body: html, contentType: "text/html" });
      try {
        return route.fulfill({
          body: readFileSync(new URL("../public" + path, import.meta.url), "utf8"),
          contentType: path.endsWith(".js") ? "application/javascript" : "text/css",
        });
      } catch {
        return route.abort();
      }
    });
    await page.route("https://cdn.jsdelivr.net/**", (route) => route.abort());
    await page.addInitScript(
      ({ admin }) => {
        const profiles = [
          {
            id: admin,
            full_name: "Activity Admin",
            email: "admin@example.test",
            status: "Active",
            created_at: "2026-10-01T00:00:00Z",
          },
          {
            id: "00000000-0000-4000-8000-000000000002",
            full_name: "No activity resident",
            status: "Active",
          },
        ];
        window.activityFailure = false;
        window.supabase = {
          createClient: () => ({
            auth: {
              getUser: async () => ({ data: { user: { id: admin } }, error: null }),
              getSession: async () => ({ data: { session: { user: { id: admin } } } }),
              onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
            },
            channel: () => ({
              on() {
                return this;
              },
              subscribe() {
                return this;
              },
            }),
            removeChannel: async () => {},
            rpc: async () => ({ data: null, error: null }),
            from(table) {
              const filters = [];
              const chain = {
                select() {
                  return this;
                },
                eq(key, value) {
                  filters.push([key, value]);
                  return this;
                },
                in() {
                  return this;
                },
                order() {
                  return this;
                },
                range() {
                  return this;
                },
                limit() {
                  return this;
                },
                maybeSingle: async () => ({ data: profiles[0], error: null }),
                then(resolve) {
                  const rows =
                    table === "profiles"
                      ? profiles
                      : table === "user_roles"
                        ? [
                            { user_id: admin, role: "admin" },
                            { user_id: profiles[1].id, role: "resident" },
                          ]
                        : table === "user_activity"
                          ? [
                              {
                                user_id: admin,
                                last_active_at: new Date(Date.now() - 300000).toISOString(),
                              },
                            ]
                          : [];
                  return Promise.resolve({
                    data: rows.filter((row) => filters.every(([key, value]) => row[key] === value)),
                    count: rows.length,
                    error:
                      table === "user_activity" && window.activityFailure
                        ? new Error("Unavailable")
                        : null,
                  }).then(resolve);
                },
              };
              return chain;
            },
          }),
        };
      },
      { admin },
    );
    await page.goto("https://activity.test/admin.html?view=users");
    await page.waitForFunction(() =>
      document.getElementById("users-body").textContent.includes("5 minutes ago"),
    );
    const cell = page.locator("#users-body tr").first().locator("td").nth(5);
    assert.match(await cell.getAttribute("title"), /Philippine time/);
    assert.match(await page.locator("#users-body").textContent(), /Not recorded yet/);
    await page.evaluate(() => {
      window.activityFailure = true;
      void loadActivityTimes();
    });
    await page.waitForFunction(() =>
      document.getElementById("users-body").textContent.includes("Unavailable"),
    );
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log(
    "Admin activity timestamps, missing data, failure state and responsive display passed.",
  );
} finally {
  await browser.close();
}
