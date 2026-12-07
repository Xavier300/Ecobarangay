import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
export async function checkAlerts(page, url) {
  await page.evaluate(() => localStorage.setItem("ecobarangay_mobile_theme_v1", "dark"));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${url}/?screen=alerts`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const row = (name) => page.getByRole("button", { name });
  await page.getByText("5 unread", { exact: true }).waitFor();
  await page.screenshot({
    path: fileURLToPath(new URL("./profile-preview/.screenshots/alerts-dark.png", import.meta.url)),
  });
  await button("Reports").click();
  assert.equal(await row(/^(Read|Unread)\..*Report Status Updated\./).count(), 2);
  await button("Details: Report Status Updated").first().click();
  await page.getByText("Current status: Complied / Resolved", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Close Report Status Updated", exact: true }).click();
  assert.deepEqual(await page.evaluate(() => window.profileFixture.alertPreferences.read), []);
  await page.evaluate(() => (window.profileFixture.openFailure = true));
  await row(/^(Read|Unread)\..*Report Status Updated\..*Status: Complied/).click();
  await page.getByText("This item is no longer available.", { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.profileFixture.alertPreferences.read), []);
  await page.evaluate(() => (window.profileFixture.openFailure = false));
  await row(/^(Read|Unread)\..*Report Status Updated\..*Status: Complied/).click();
  await page.getByText("Complete status history", { exact: true }).waitFor();
  await page
    .getByText("Official Notes: Chemical containers need specialist handling.", { exact: true })
    .waitFor();
  assert.equal((await page.evaluate(() => window.profileFixture.alertPreferences.read)).length, 1);
  await page.getByRole("dialog").getByRole("button", { name: "Go back", exact: true }).click();
  await button("Forms").click();
  await row(/^(Read|Unread)\..*Compliance form Verified\./).click();
  await page.getByText("Collection Form", { exact: true }).waitFor();
  await page.getByRole("dialog").getByText("Sorted correctly.", { exact: true }).waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "Go back", exact: true }).click();
  await button("Collections").click();
  await row(/^(Read|Unread)\..*Collection today\./).click();
  await page.getByText("Collection Schedule", { exact: true }).waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "Go back", exact: true }).click();
  await button("Dismiss alert: Collection today").click();
  assert.equal(
    (await page.evaluate(() => window.profileFixture.alertPreferences.dismissed)).length,
    0,
  );
  await page.evaluate(() =>
    window.profileFixture.alertButtons.find((b) => b.text === "Dismiss").onPress(),
  );
  await button("Undo").waitFor();
  assert.equal(
    (await page.evaluate(() => window.profileFixture.alertPreferences.dismissed)).length,
    1,
  );
  await button("Undo").click();
  await row(/^(Read|Unread)\..*Collection today\./).waitFor();
  await button("Announcements").click();
  await row(/^(Read|Unread)\..*Barangay cleanup\./).click();
  await page.getByText(/End of complete announcement/).waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "Go back", exact: true }).click();
  await button("Dismiss alert: Barangay cleanup").click();
  await page.reload();
  await button("Restore dismissed alerts (1)").waitFor();
  await button("Restore dismissed alerts (1)").click();
  await button("Mark all read").click();
  await page.getByText("All caught up", { exact: true }).waitFor();
  await button("Unread").click();
  await page.getByText("All caught up. No unread alerts.", { exact: true }).waitFor();
  await page.evaluate(() => window.profileFixture.setOffline(true));
  await page.getByText(/Offline: showing alerts/).waitFor();
  await button("All").click();
  for (const mode of ["dark", "light"]) {
    await page.evaluate(
      (value) => localStorage.setItem("ecobarangay_mobile_theme_v1", value),
      mode,
    );
    await page.reload();
    for (const width of [320, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      assert.ok((await button("Mark all read").boundingBox()).height >= 48);
      assert.ok((await button("All").boundingBox()).height >= 48);
      if (width === 390 && mode === "light")
        await page.screenshot({
          path: fileURLToPath(
            new URL("./profile-preview/.screenshots/alerts-light.png", import.meta.url),
          ),
        });
    }
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addStyleTag({
    content: 'div[dir="auto"]{font-size:20px!important;line-height:1.4!important}',
  });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.goto(`${url}/?screen=alerts&role=collector`);
  await button("Forms").waitFor();
  assert.equal(await button("Reports").count(), 0);
  await button("Forms").click();
  await row(/^(Read|Unread)\..*Resident compliance form needs review\./).waitFor();
  console.log(
    "Alerts fixture UI passes: related report/form/schedule/announcement views, failed opens stay unread, local read/dismiss/Undo/restore persistence, filters, offline state, Collector categories and 8 responsive theme layouts.",
  );
}
