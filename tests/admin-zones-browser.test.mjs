import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";

const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const records = {
      service_areas: Array.from({ length: 6 }, (_, i) => ({
        id: `zone-${i + 1}`,
        zone: `Zone ${i + 1}`,
        active: i !== 5,
      })),
      profiles: [
        { id: "admin", full_name: "Admin", status: "Active" },
        { id: "r1", full_name: "Resident One", zone: "Zone 2", status: "Active" },
        { id: "r2", full_name: "Resident Two", zone: "Zone 2", status: "Disabled" },
        { id: "collector", full_name: "Collector Team", status: "Active" },
      ],
      user_roles: [
        { user_id: "admin", role: "admin" },
        { user_id: "r1", role: "resident" },
        { user_id: "r2", role: "resident" },
        { user_id: "collector", role: "collector" },
      ],
      schedules: [
        {
          id: "00000000-0000-4000-8000-000000000002",
          zone: "Zone 2",
          status: "Scheduled",
          collector_id: "collector",
          time_start: "08:00:00",
          time_end: "10:00:00",
          day_of_week: "Mon",
          waste_type: "Recyclable",
          notes: JSON.stringify({ collection_date: "2099-10-09" }),
        },
      ],
      reports: [{ id: "report", status: "Hazardous" }],
      compliance_forms: [],
      system_logs: [],
    };
    window.zoneFixture = {
      records,
      writes: [],
      queries: 0,
      fail: new URLSearchParams(location.search).has("fail"),
      deny: false,
    };
    window.EB = {
      state: {
        ready: true,
        role: "admin",
        session: { user: { id: "admin", email: "admin@example.test" } },
        profile: records.profiles[0],
      },
      hydrateAll: async () => {},
      refreshLiveData: async () => {},
      signOut: () => {},
      supabase: {
        auth: { getUser: async () => ({ data: { user: { id: "admin" } }, error: null }) },
        from(table) {
          let values, ids, range;
          const filters = [];
          const query = {
            eq(key, value) {
              filters.push((row) => row[key] === value);
              return this;
            },
            maybeSingle: async () => ({
              data: structuredClone(
                records[table].find((row) => filters.every((filter) => filter(row))) || null,
              ),
              error: null,
            }),
            select() {
              return this;
            },
            order() {
              return this;
            },
            limit() {
              return this;
            },
            range(start, end) {
              range = [start, end];
              return this;
            },
            in(key, list) {
              ids = list;
              filters.push((row) => list.includes(row[key]));
              return this;
            },
            update(value) {
              values = value;
              return this;
            },
            then(resolve, reject) {
              window.zoneFixture.queries++;
              if (window.zoneFixture.fail)
                return Promise.resolve({ error: { message: "Connection unavailable" } }).then(
                  resolve,
                  reject,
                );
              if (values) {
                window.zoneFixture.writes.push({ table, values, ids });
                if (window.zoneFixture.deny)
                  return Promise.resolve({ data: [], error: null }).then(resolve, reject);
                const changed = records[table].filter((row) => ids.includes(row.id));
                changed.forEach((row) => Object.assign(row, values));
                return Promise.resolve({ data: structuredClone(changed), error: null }).then(
                  resolve,
                  reject,
                );
              }
              const matches = records[table].filter((row) =>
                filters.every((filter) => filter(row)),
              );
              const rows = range ? matches.slice(range[0], range[1] + 1) : matches;
              return Promise.resolve({ data: structuredClone(rows), error: null }).then(
                resolve,
                reject,
              );
            },
          };
          return query;
        },
      },
    };
  });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "ecobarangay.test") return route.abort();
    const name = url.pathname.slice(1);
    if (name === "db.js") return route.fulfill({ contentType: "text/javascript", body: "" });
    if (
      ![
        "admin.html",
        "collection-dates.js",
        "admin-zones.js",
        "admin-zones-data.js",
        "admin-zones.css",
        "admin-activity-data.js",
        "admin-activity.js",
        "admin-activity.css",
        "admin-attention-data.js",
        "admin-attention.js",
        "admin-attention.css",
        "admin-invitations.js",
        "admin-invitations.css",
      ].includes(name)
    )
      return route.abort();
    await route.fulfill({
      contentType: name.endsWith(".html")
        ? "text/html"
        : name.endsWith(".css")
          ? "text/css"
          : "text/javascript",
      body: await readFile(new URL(`../public/${name}`, import.meta.url), "utf8"),
    });
  });
  await page.goto("https://ecobarangay.test/admin.html?view=zones");
  await page.waitForFunction(() => document.getElementById("zones-total").textContent === "6");
  assert.equal(await page.locator("#zones-active").textContent(), "5");
  assert.equal(await page.locator("#zones-inactive").textContent(), "1");
  assert.equal(await page.locator("#zones-integrity").isVisible(), false);
  const row = page.locator('#area-list tr[data-zone="Zone 2"]');
  assert.equal(await row.locator("td").nth(2).textContent(), "1");
  assert.equal(await row.locator("td").nth(3).textContent(), "1");
  assert.equal(await row.locator("td").nth(4).textContent(), "Unavailable");
  await page.getByRole("button", { name: "View details for Zone 2", exact: true }).click();
  assert.match(await page.locator("#zones-details-content").innerText(), /Collector Team/);
  assert.match(await page.locator("#zones-details-content").innerText(), /Disabled residents/);
  assert.match(await page.locator("#zones-details-content").innerText(), /10:00 AM/);
  assert.match(await page.locator("#zones-details-content").innerText(), /Recent Zone Activity/);
  assert.match(
    await page.getByRole("link", { name: "View Schedule", exact: true }).getAttribute("href"),
    /activity=schedule&record=00000000-0000-4000-8000-000000000002&source=zones/,
  );
  const rects = await page.evaluate(() => ({
    table: document.querySelector(".zones-table-card").getBoundingClientRect().right,
    details: document.getElementById("zones-details").getBoundingClientRect().left,
  }));
  assert.ok(rects.details >= rects.table, "Desktop panel sits beside the table");
  await mkdir(new URL("../tmp/zone-previews/", import.meta.url), { recursive: true });
  await page.screenshot({
    path: new URL("../tmp/zone-previews/desktop.png", import.meta.url).pathname.replace(
      /^\/([A-Z]:)/,
      "$1",
    ),
    fullPage: true,
  });
  await page.getByRole("button", { name: "View List", exact: true }).click();
  assert.match(page.url(), /view=users.*role=resident.*zone=Zone/);
  assert.equal(await page.locator("#role-filter").inputValue(), "resident");
  assert.equal(await page.locator("#zone-filter").inputValue(), "Zone 2");
  assert.equal(await page.locator("#users-body tr").count(), 2);
  await page.goto("https://ecobarangay.test/admin.html?view=zones");
  await page
    .getByRole("button", { name: "View 1 active residents in Zone 2", exact: true })
    .click();
  assert.equal(await page.locator("#status-filter").inputValue(), "Active");
  assert.equal(await page.locator("#users-body tr").count(), 1);
  assert.match(page.url(), /status=Active/);
  await page.reload();
  await page.getByRole("button", { name: "Suspend Resident One", exact: true }).waitFor();
  assert.equal(await page.locator("#status-filter").inputValue(), "Active");
  assert.equal(await page.locator("#users-body tr").count(), 1);
  await page.goto("https://ecobarangay.test/admin.html?view=zones");
  await page.getByRole("button", { name: "Deactivate Zone 2", exact: true }).click();
  assert.match(
    await page.locator("#zones-confirm-description").innerText(),
    /2 registered Resident accounts and 1 upcoming collections/,
  );
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  assert.equal(await page.evaluate(() => window.zoneFixture.writes.length), 0);
  await page.getByRole("button", { name: "Deactivate Zone 2", exact: true }).click();
  await page.getByRole("button", { name: "Confirm Deactivation", exact: true }).click();
  await page.waitForFunction(() => document.getElementById("zones-inactive").textContent === "2");
  assert.deepEqual(await page.evaluate(() => window.zoneFixture.writes), [
    { table: "service_areas", values: { active: false }, ids: ["zone-2"] },
  ]);
  assert.equal(await page.evaluate(() => window.zoneFixture.records.profiles[1].status), "Active");
  assert.equal(
    await page.evaluate(() => window.zoneFixture.records.schedules[0].status),
    "Scheduled",
  );
  await page.getByRole("button", { name: "Activate Zone 2", exact: true }).click();
  await page.evaluate(() => (window.zoneFixture.deny = true));
  await page.getByRole("button", { name: "Activate Zone", exact: true }).click();
  await page.waitForFunction(() =>
    document
      .getElementById("zones-confirm-error")
      .textContent.includes("could not be fully updated"),
  );
  assert.equal(await page.locator("#zones-inactive").textContent(), "2");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.evaluate(() => {
    window.zoneFixture.deny = false;
    window.zoneFixture.records.profiles.push({
      id: "new",
      full_name: "New Resident",
      zone: "Zone 2",
      status: "Active",
    });
    window.zoneFixture.records.user_roles.push({ user_id: "new", role: "resident" });
    for (let i = 0; i < 5; i++) document.dispatchEvent(new CustomEvent("eb:data"));
  });
  await page.waitForFunction(
    () =>
      document.querySelector('#area-list tr[data-zone="Zone 2"]').children[2].textContent === "2",
  );
  assert.equal(await page.locator("#area-list tbody tr").count(), 6);
  for (const width of [320, 390, 768, 1280, 1600]) {
    await page.setViewportSize({ width, height: 800 });
    if (width <= 600) {
      assert.equal(await page.locator("#area-list thead").isVisible(), false);
      assert.equal(
        await page
          .locator("#area-list td")
          .first()
          .evaluate((node) => getComputedStyle(node).display),
        "flex",
      );
    }
    await page.getByRole("button", { name: "View details for Zone 2", exact: true }).click();
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      `No body overflow at ${width}`,
    );
    if (width <= 1100)
      assert.ok(
        await page.evaluate(() => document.getElementById("zones-details").matches(":modal")),
      );
    await page.screenshot({
      path: new URL(`../tmp/zone-previews/${width}.png`, import.meta.url).pathname.replace(
        /^\/([A-Z]:)/,
        "$1",
      ),
      fullPage: width > 1100,
    });
    if (width <= 1100) await page.keyboard.press("Escape");
    else await page.getByRole("button", { name: "Close zone details", exact: true }).click();
    assert.equal(await page.locator("#zones-details").getAttribute("open"), null);
  }
  await page.evaluate(() => (window.zoneFixture.fail = true));
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await page.waitForFunction(() => !document.getElementById("zones-error").hidden);
  assert.equal(await page.locator("#zones-total").textContent(), "6");
  await page.evaluate(() => (window.zoneFixture.fail = false));
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await page.waitForFunction(() => document.getElementById("zones-error").hidden);
  await page.evaluate(() => {
    window.zoneFixture.savedAreas = structuredClone(window.zoneFixture.records.service_areas);
    window.zoneFixture.records.service_areas.pop();
    document.dispatchEvent(new CustomEvent("eb:data"));
  });
  await page.waitForFunction(() => document.getElementById("zones-total").textContent === "5");
  assert.match(
    await page.locator("#zones-integrity").innerText(),
    /Missing configured zones: Zone 6/,
  );
  await page.evaluate(() => {
    window.zoneFixture.records.service_areas = window.zoneFixture.savedAreas;
    document.dispatchEvent(new CustomEvent("eb:data"));
  });
  await page.waitForFunction(() => document.getElementById("zones-total").textContent === "6");
  await page.evaluate(() => (window.EB.state.role = "official"));
  await page.getByRole("button", { name: "Deactivate Zone 1", exact: true }).click();
  await page.getByRole("button", { name: "Confirm Deactivation", exact: true }).click();
  await page.waitForFunction(() =>
    document.getElementById("zones-confirm-error").textContent.includes("Admin session"),
  );
  assert.equal(
    await page.evaluate(() => window.zoneFixture.writes.length),
    2,
    "Official cannot send an Admin mutation",
  );
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.evaluate(() => {
    window.EB.state.role = "admin";
    window.zoneFixture.records.user_roles[0].role = "official";
  });
  await page.getByRole("button", { name: "Deactivate Zone 1", exact: true }).click();
  await page.getByRole("button", { name: "Confirm Deactivation", exact: true }).click();
  await page.waitForFunction(() =>
    document.getElementById("zones-confirm-error").textContent.includes("Admin authorization"),
  );
  assert.equal(
    await page.evaluate(() => window.zoneFixture.writes.length),
    2,
    "Revoked backend Admin role cannot send a zone mutation despite cached frontend role",
  );
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.evaluate(() => {
    window.zoneFixture.records.user_roles[0].role = "admin";
    window.zoneFixture.records.service_areas = [];
  });
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await page.waitForFunction(() => document.getElementById("zones-total").textContent === "0");
  assert.match(await page.locator("#area-list").innerText(), /No zones configured/);
  await page.goto("https://ecobarangay.test/admin.html?view=attention");
  await page.waitForFunction(() => document.querySelectorAll(".attention-record").length === 2);
  await page.evaluate(() => {
    const records = window.zoneFixture.records;
    const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    records.profiles[3].id = id(1);
    records.user_roles[3].user_id = id(1);
    records.schedules[0].id = id(2);
    records.schedules[0].collector_id = null;
    records.reports = [
      {
        id: id(4),
        status: "Hazardous",
        title: "Special",
        location: "Reported location",
        official_notes: "Official notes",
        created_at: "2026-10-01T00:00:00Z",
      },
    ];
    records.compliance_forms = [
      {
        id: id(5),
        resident_id: "r1",
        collection_zone: "Zone 2",
        collection_date: "2099-10-09",
        schedule_id: id(2),
        status: "Under Review",
        created_at: "2026-10-02T00:00:00Z",
      },
    ];
    for (let i = 0; i < 5; i++) document.dispatchEvent(new CustomEvent("eb:data"));
  });
  await page.waitForFunction(() => document.querySelectorAll(".attention-record").length === 3);
  assert.equal(await page.locator("#attention-bell-count").textContent(), "3");
  assert.equal(await page.locator("#overview-reports").textContent(), "1");
  assert.equal(await page.locator("#notifications-summary .notification-preview").count(), 3);
  assert.doesNotMatch(
    await page.locator("#notifications-summary").innerText(),
    /0 .*issues|invitations/,
  );
  const assign = page.getByRole("link", { name: "Assign Collector", exact: true });
  assert.match(
    await assign.getAttribute("href"),
    /activity=schedule&record=.*source=attention&operation=assign/,
  );
  await page.locator('[data-attention-filter="critical"]').click();
  assert.equal(await page.locator(".attention-record").count(), 1);
  assert.match(
    await page.locator("#attention-body").innerText(),
    /Current hazardous classification/,
  );
  for (const [category, count] of [
    ["schedules", 1],
    ["reports", 1],
    ["compliance", 1],
    ["accounts", 0],
    ["zones", 0],
  ]) {
    await page.locator(`[data-attention-filter="${category}"]`).click();
    assert.equal(
      await page.locator(".attention-record").count(),
      count,
      `${category} filter matches its records`,
    );
  }
  await page.locator('[data-attention-filter="invitations"]').click();
  assert.match(
    await page.locator("#attention-body").innerText(),
    /Invitation lifecycle monitoring is unavailable/,
  );
  await page.locator('[data-attention-filter="all"]').click();
  for (const width of [320, 390, 768, 1280, 1600, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      `Attention has no overflow at ${width}`,
    );
  }
  await page.evaluate(() => (window.zoneFixture.records.reports = []));
  await page.getByRole("link", { name: "View Report", exact: true }).click();
  assert.match(
    await page.locator(".attention-status").innerText(),
    /record is no longer available/,
  );
  await page.evaluate(() => {
    window.zoneFixture.records.schedules[0].collector_id =
      window.zoneFixture.records.profiles[3].id;
    window.zoneFixture.records.compliance_forms[0].status = "Verified";
    for (let i = 0; i < 5; i++) document.dispatchEvent(new CustomEvent("eb:data"));
  });
  await page.waitForFunction(() =>
    document.getElementById("attention-body").textContent.includes("All caught up"),
  );
  assert.equal(await page.locator(".attention-record").count(), 0);
  assert.equal(await page.locator("#attention-bell-count").isVisible(), false);
  assert.match(await page.locator("#notifications-summary").innerText(), /All caught up/);
  await page.evaluate(() => (window.zoneFixture.fail = true));
  await page
    .locator('[data-admin-view="attention"]')
    .getByRole("button", { name: "Refresh", exact: true })
    .click();
  await page.waitForFunction(() =>
    document.getElementById("attention-body").textContent.includes("unavailable"),
  );
  assert.equal(await page.locator("#overview-reports").textContent(), "—");
  assert.doesNotMatch(await page.locator("#notifications-summary").innerText(), /All caught up/);
  await page.evaluate(() => (window.zoneFixture.fail = false));
  await page
    .locator('[data-admin-view="attention"]')
    .getByRole("button", { name: "Retry", exact: true })
    .click();
  await page.waitForFunction(() =>
    document.getElementById("attention-body").textContent.includes("All caught up"),
  );
  await page.evaluate(() => {
    window.EB.state.role = "official";
    document.dispatchEvent(new CustomEvent("eb:data"));
  });
  await page.waitForFunction(() =>
    document.getElementById("attention-body").textContent.includes("unavailable"),
  );
  await page.goto("https://ecobarangay.test/admin.html?view=zones&fail=1");
  await page.waitForFunction(() => !document.getElementById("zones-error").hidden);
  assert.equal(await page.locator("#zones-total").textContent(), "?");
  assert.equal(await page.locator("#zones-total").getAttribute("aria-label"), "Unavailable");
  assert.deepEqual(errors, []);
  console.log(
    "Zones browser checks passed: counts, details, filtering, safe writes, denial, realtime, responsive drawer, errors, Admin guard.",
  );
} finally {
  await browser.close();
}
