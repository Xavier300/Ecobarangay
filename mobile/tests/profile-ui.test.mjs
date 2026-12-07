import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { chromium } from "playwright-core";
import { checkAlerts } from "./alerts-ui.mjs";
import { checkCompliance } from "./compliance-ui.mjs";
import { checkSchedule } from "./schedule-ui.mjs";

await build({
  configFile: fileURLToPath(new URL("./profile-preview/vite.config.mjs", import.meta.url)),
  logLevel: "error",
});
const server = createServer(async (request, response) => {
  try {
    const path = new URL(request.url, "http://localhost").pathname;
    if (path !== "/" && !/^\/assets\/[A-Za-z0-9_.-]+$/.test(path)) {
      response.writeHead(404);
      response.end();
      return;
    }
    const content = await readFile(
      new URL(
        `./profile-preview/dist/${path === "/" ? "index.html" : path.slice(1)}`,
        import.meta.url,
      ),
    );
    response.writeHead(200, {
      "Content-Type": path.endsWith(".js")
        ? "text/javascript"
        : path.endsWith(".ttf")
          ? "font/ttf"
          : "text/html",
    });
    response.end(content);
  } catch {
    response.writeHead(404);
    response.end();
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const url = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url);
  await page.getByRole("button", { name: "Personal Information", exact: true }).waitFor();
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  await click("Personal Information");
  assert.ok(await page.getByRole("button", { name: "Save Changes", exact: true }).isDisabled());
  assert.equal(await page.getByLabel("Full Name", { exact: true }).inputValue(), "Maria Santos");
  assert.equal(await page.getByRole("textbox").count(), 2, "Email and zone cannot be edited");
  await page.getByLabel("Full Name", { exact: true }).fill("");
  await page.getByLabel("Phone Number", { exact: true }).fill("12");
  await click("Save Changes");
  await page.getByText("Enter your full name.", { exact: true }).waitFor();
  assert.match(await page.locator("body").innerText(), /11-digit contact number/);
  assert.equal(await page.evaluate(() => window.profileFixture.calls.length), 0);
  await click("Cancel");
  await click("Personal Information");
  assert.equal(
    await page.getByLabel("Full Name", { exact: true }).inputValue(),
    "Maria Santos",
    "Canceled draft resets",
  );
  await page.getByLabel("Full Name", { exact: true }).fill("Maria Updated");
  await click("Save Changes");
  await page.getByText("Your account details were saved.", { exact: true }).waitFor();
  assert.deepEqual(
    await page.evaluate(() =>
      window.profileFixture.calls.find((call) => call.operation === "update"),
    ),
    {
      operation: "update",
      table: "profiles",
      values: { full_name: "Maria Updated", phone: "09123456789" },
      filter: { key: "id", value: "resident" },
    },
  );
  await click("Personal Information");
  await page.getByLabel("Full Name", { exact: true }).fill("Error Draft");
  await page.evaluate(() => (window.profileFixture.error = "Permission denied"));
  await click("Save Changes");
  await page.getByText("Permission denied", { exact: true }).waitFor();
  await page.evaluate(() => (window.profileFixture.error = null));
  await click("Cancel");
  await click("Password & Security");
  await click("Send Password Reset Link");
  await page.getByText(/Reset link sent/).waitFor();
  assert.ok(
    await page.getByRole("button", { name: "Send Password Reset Link", exact: true }).isDisabled(),
  );
  assert.deepEqual(
    await page.evaluate(() =>
      window.profileFixture.calls.find((call) => call.operation === "reset"),
    ),
    { operation: "reset", email: "resident@example.test" },
  );
  await click("Done");
  await click("Edit profile photo");
  await page.evaluate(() => (window.profileFixture.permission = false));
  await click("Take Photo");
  await page.getByText(/Allow camera access/).waitFor();
  assert.equal(
    await page.evaluate(
      () => window.profileFixture.calls.filter((call) => call.operation === "upload").length,
    ),
    0,
  );
  await page.evaluate(() => {
    window.profileFixture.permission = true;
    window.profileFixture.canceled = true;
  });
  await click("Choose from Gallery");
  assert.equal(
    await page.evaluate(
      () => window.profileFixture.calls.filter((call) => call.operation === "upload").length,
    ),
    0,
  );
  await page.evaluate(() => (window.profileFixture.canceled = false));
  await click("Choose from Gallery");
  await page.getByText("Profile photo updated.", { exact: true }).waitFor();
  await click("Profile Photo");
  await click("Remove Photo");
  await page.waitForFunction(() =>
    window.profileFixture.calls.some((call) => call.operation === "removePhoto"),
  );
  await page.getByRole("button", { name: "Personal Information", exact: true }).waitFor();
  await page.evaluate(() => window.profileFixture.setOffline(true));
  await click("Profile Photo");
  for (const name of ["Take Photo", "Choose from Gallery", "Remove Photo"])
    assert.ok(await page.getByRole("button", { name, exact: true }).isDisabled());
  await click("Cancel");
  await click("Password & Security");
  assert.ok(
    await page.getByRole("button", { name: "Send Password Reset Link", exact: true }).isDisabled(),
  );
  await click("Done");
  await click("Personal Information");
  await page.getByLabel("Full Name", { exact: true }).fill("Offline Draft");
  assert.ok(await page.getByRole("button", { name: "Save Changes", exact: true }).isDisabled());
  await click("Cancel");
  await click("Appearance, Dark");
  await page.getByRole("radio", { name: "Light mode", exact: true }).click();
  assert.equal(
    await page.evaluate(() => localStorage.getItem("ecobarangay_mobile_theme_v1")),
    "light",
  );
  await click("Done");
  await page.getByRole("button", { name: "Appearance, Light", exact: true }).waitFor();
  await page.reload();
  await page.getByRole("button", { name: "Appearance, Light", exact: true }).waitFor();
  await page.evaluate(() => window.profileFixture.setOffline(false));
  for (const [name, destination] of [
    ["3 Reports", "reports"],
    ["2 Forms", "forms"],
    ["Report History", "reports"],
    ["Collection Forms", "forms"],
    ["Alerts", "alerts"],
  ]) {
    await click(name);
    assert.equal(
      await page.evaluate(() => window.profileFixture.calls.at(-1).destination),
      destination,
    );
  }
  await click("1 Approved forms verified by the barangay");
  await page.getByText("Approved Collection Forms", { exact: true }).waitFor();
  assert.match(await page.locator("body").innerText(), /Verified/);
  assert.equal(
    await page.getByRole("button", { name: "Submit pre-collection form", exact: true }).count(),
    0,
  );
  await click("Go back");
  await click("Privacy Policy");
  await click("Terms of Use");
  assert.deepEqual(
    await page.evaluate(() =>
      window.profileFixture.calls
        .filter((call) => call.operation === "route")
        .map((call) => call.route.params.notice),
    ),
    ["privacy", "terms"],
  );
  await click("Sign Out");
  await click("Cancel");
  assert.equal(
    await page.evaluate(
      () => window.profileFixture.calls.filter((call) => call.operation === "signOut").length,
    ),
    0,
  );
  await click("Sign Out");
  await page.getByRole("button", { name: "Sign Out", exact: true }).last().click();
  await page.waitForFunction(() =>
    window.profileFixture.calls.some((call) => call.operation === "signOut"),
  );
  await mkdir(new URL("./profile-preview/.screenshots/", import.meta.url), { recursive: true });
  let layouts = 0;
  for (const mode of ["dark", "light"]) {
    await page.evaluate((mode) => localStorage.setItem("ecobarangay_mobile_theme_v1", mode), mode);
    await page.reload();
    for (const width of [320, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      await page.getByRole("button", { name: "Personal Information", exact: true }).waitFor();
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        `${mode} ${width} profile overflow`,
      );
      await page.evaluate(() =>
        document.querySelectorAll("*").forEach((element) => {
          if (element.scrollTop) element.scrollTop = 0;
        }),
      );
      await page.screenshot({
        path: fileURLToPath(
          new URL(`./profile-preview/.screenshots/${mode}-${width}.png`, import.meta.url),
        ),
      });
      for (const name of [
        "Personal Information",
        "Profile Photo",
        "Password & Security",
        `Appearance, ${mode === "dark" ? "Dark" : "Light"}`,
        "Sign Out",
      ]) {
        await click(name);
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
          `${mode} ${width} ${name} overflow`,
        );
        const close = page.getByRole("button", { name: /^Close / }).last();
        assert.ok(await close.isVisible());
        if (width === 390 && name === "Personal Information") {
          await page.waitForTimeout(350);
          await page.screenshot({
            path: fileURLToPath(
              new URL(`./profile-preview/.screenshots/${mode}-personal.png`, import.meta.url),
            ),
          });
        }
        await close.click();
        layouts++;
      }
    }
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addStyleTag({
    content: 'div[dir="auto"]{font-size:20px!important;line-height:1.4!important}',
  });
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    "Large text fits narrow profile",
  );
  await click("Personal Information");
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    "Large text fits editing sheet",
  );
  await checkAlerts(page, url);
  await checkCompliance(page, url);
  await checkSchedule(page, url);
  for (const timezoneId of ["Asia/Tokyo", "America/Los_Angeles"]) {
    const timezonePage = await browser.newPage({ timezoneId });
    await checkSchedule(timezonePage, url);
    await timezonePage.close();
  }
  assert.deepEqual(errors, []);
  await page.goto(`${url}/?screen=awareness`);
  await page.getByText("TIP OF THE WEEK", { exact: true }).waitFor();
  const tip = await page
    .getByText("TIP OF THE WEEK", { exact: true })
    .locator("..")
    .locator("..")
    .innerText();
  await page.reload();
  assert.equal(
    await page
      .getByText("TIP OF THE WEEK", { exact: true })
      .locator("..")
      .locator("..")
      .innerText(),
    tip,
    "Tip does not randomize on reopening",
  );
  const search = page.getByRole("textbox", { name: "Search waste items", exact: true });
  for (const [query, name] of [
    ["BATERY", "Batteries"],
    ["aluminium", "Aluminum cans"],
    ["food scraps", "Food scraps"],
    ["sachets", "Sachets"],
    ["broken glass", "Broken glass"],
  ]) {
    await search.fill(query);
    await page.getByText(name, { exact: true }).first().waitFor();
    await page.getByText("1 item found", { exact: true }).waitFor();
  }
  await search.fill("unknown toxic liquid");
  await page.getByText(/No matching item/).waitFor();
  await click("Clear waste search");
  assert.equal(await search.inputValue(), "");
  await click("Recyclables");
  const recycle = page.getByRole("button", { name: "Recyclables", exact: true });
  assert.equal(await recycle.getAttribute("aria-expanded"), "true");
  await page.getByText("BELONGS HERE", { exact: true }).waitFor();
  await page.getByText("PREPARE IT", { exact: true }).waitFor();
  await page.getByText("DO NOT INCLUDE", { exact: true }).waitFor();
  await click("Biodegradables");
  assert.equal(
    await recycle.getAttribute("aria-expanded"),
    "false",
    "Only one guide opens at a time",
  );
  await click("Biodegradables");
  assert.equal(
    await page
      .getByRole("button", { name: "Biodegradables", exact: true })
      .getAttribute("aria-expanded"),
    "false",
  );
  for (const name of [
    "How to Segregate at Home",
    "Before Collection",
    "Home Composting Basics",
    "Batteries",
    "Light bulbs",
    "Electronic waste",
    "Expired medicines",
    "Construction debris",
  ]) {
    await click(name);
    assert.equal(
      await page.getByRole("button", { name, exact: true }).getAttribute("aria-expanded"),
      "true",
    );
  }
  for (const [name, destination] of [
    ["View Collection Schedule", "schedule"],
    ["Open Self-Compliance", "compliance"],
    ["Report Illegal Dumping", "report"],
  ]) {
    await click(name);
    assert.equal(
      await page.evaluate(() => window.profileFixture.calls.at(-1).destination),
      destination,
    );
  }
  await click("Contact Barangay");
  assert.equal(
    await page.evaluate(() => window.profileFixture.calls.at(-1).title),
    "Contact Barangay",
  );
  await page.evaluate(() => window.profileFixture.setOffline(true));
  await search.fill("light bulbs");
  await page.getByText(/Some bulbs contain mercury/).waitFor();
  await click("Laws & Reporting");
  await page.getByText(/not today's assessed fines/).waitFor();
  const laws = [
    "Littering or dumping in public places",
    "Dumping or burying waste in flood-prone areas",
    "Bulk dumping outside authorized facilities",
    "Protect canals, rivers and coastal waters",
  ];
  for (const name of laws) {
    await click(name);
    await page.getByText("PROHIBITED ACTIVITY", { exact: true }).waitFor();
    await page.getByText("LEGAL BASIS", { exact: true }).waitFor();
    await page.getByText("PENALTY INFORMATION", { exact: true }).waitFor();
  }
  const sourceNames = [
    "Read RA 9003: RA 9003 · Solid Waste Management Act",
    "Read RA 9275: RA 9275 · Philippine Clean Water Act",
    "Read RA 11898: RA 11898 · EPR amendment",
  ];
  const link = (name) => page.getByRole("link", { name, exact: true });
  await link(sourceNames[0]).click();
  await page.getByText(/Connect to the internet to open external law sources/).waitFor();
  assert.equal(
    await page.evaluate(
      () => window.profileFixture.calls.filter((call) => call.operation === "link").length,
    ),
    0,
  );
  await page.evaluate(() => window.profileFixture.setOffline(false));
  for (const name of sourceNames) await link(name).click();
  assert.deepEqual(
    await page.evaluate(() =>
      window.profileFixture.calls
        .filter((call) => call.operation === "link")
        .map((call) => call.url),
    ),
    [
      "https://lawphil.net/statutes/repacts/ra2001/ra_9003_2001.html",
      "https://lawphil.net/statutes/repacts/ra2004/ra_9275_2004.html",
      "https://lawphil.net/statutes/repacts/ra2022/ra_11898_2022.html",
    ],
  );
  await page.evaluate(() => (window.profileFixture.linkError = true));
  await link(sourceNames[0]).click();
  await page.getByText(/Could not open the law source/).waitFor();
  await click("Report Illegal Dumping");
  assert.equal(await page.evaluate(() => window.profileFixture.calls.at(-1).destination), "report");
  let awarenessLayouts = 0;
  for (const mode of ["dark", "light"]) {
    await page.evaluate((mode) => localStorage.setItem("ecobarangay_mobile_theme_v1", mode), mode);
    await page.reload();
    for (const width of [320, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      await click("Guides");
      assert.ok(
        (await page.getByRole("button", { name: "Guides", exact: true }).boundingBox()).height >=
          48,
        "Awareness tab touch target",
      );
      await click("Residuals with Potential for Recycling");
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await search.fill("batteries");
      await page.getByText("1 item found", { exact: true }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await click("Clear waste search");
      await page.evaluate(() =>
        document.querySelectorAll("*").forEach((element) => {
          if (element.scrollTop) element.scrollTop = 0;
        }),
      );
      if (width === 390)
        await page.screenshot({
          path: fileURLToPath(
            new URL(`./profile-preview/.screenshots/awareness-${mode}.png`, import.meta.url),
          ),
        });
      await click("Laws & Reporting");
      await click(laws[2]);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      awarenessLayouts += 3;
    }
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addStyleTag({
    content: 'div[dir="auto"]{font-size:20px!important;line-height:1.4!important}',
  });
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    "Large text fits awareness laws",
  );
  await click("Guides");
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    "Large text fits awareness guides",
  );
  assert.deepEqual(errors, []);
  console.log(
    `Resident Profile UI passes: validation, draft reset, authorized save shape/errors, recovery, photo actions/permissions, offline guards, local themes, navigation/history, signout, and ${layouts} sheet layouts.`,
  );
  console.log(
    `Awareness UI passes: accordions, search, offline guides/links, stable tip, quick actions, legal source success/errors and ${awarenessLayouts} responsive layouts.`,
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
