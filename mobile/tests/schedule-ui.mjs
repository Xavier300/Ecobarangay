import assert from "node:assert/strict";

export async function checkSchedule(page, url) {
  await page.clock.install({ time: new Date("2026-10-10T07:00:00+08:00") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${url}/?screen=schedule`);
  await page.getByText("Collections", { exact: true }).waitFor();
  assert.equal(await page.getByText("Collections", { exact: true }).count(), 1);
  assert.equal(await page.getByText("October 13, 2026", { exact: true }).count(), 1);
  assert.equal(await page.getByText("Recyc", { exact: true }).count(), 1);
  assert.equal(await page.getByText("Bio", { exact: true }).count(), 1);
  assert.equal(await page.getByText("Resid", { exact: true }).count(), 0);
  assert.equal(await page.getByText("Scheduled", { exact: true }).count(), 2);
  assert.equal(await page.getByText("6:00 AM – 8:00 AM", { exact: true }).count(), 1);
  assert.equal(await page.getByText("9:00 AM – 10:00 AM", { exact: true }).count(), 1);
  assert.equal(await page.getByText("No released schedule", { exact: true }).count(), 0);

  await page.getByRole("button", { name: /^2026-10-14,/ }).click();
  await page.getByText("October 14, 2026", { exact: true }).waitFor();
  assert.equal(await page.getByText("Resid", { exact: true }).count(), 1);
  assert.equal(await page.getByText("Recyc", { exact: true }).count(), 0);
  assert.equal(await page.getByText("Bio", { exact: true }).count(), 0);
  assert.equal(await page.getByText("Scheduled", { exact: true }).count(), 1);

  await page.getByRole("button", { name: "2026-10-15", exact: true }).click();
  await page.getByText("No collection scheduled for this date.", { exact: true }).waitFor();
  assert.equal(await page.getByText("Scheduled", { exact: true }).count(), 0);
  await page.getByRole("button", { name: "Zone color guide", exact: true }).click();
  await page.getByText("Zone 6", { exact: true }).waitFor();

  for (const theme of ["light", "dark"]) {
    for (const width of [320, 390, 768, 1024]) {
      await page.evaluate(
        (value) => localStorage.setItem("ecobarangay_mobile_theme_v1", value),
        theme,
      );
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${url}/?screen=schedule`);
      await page.getByText("Collections", { exact: true }).waitFor();
      assert.equal(await page.getByText("Scheduled", { exact: true }).count(), 2);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
  }
  await page.goto(`${url}/?screen=schedule&weekly=1`);
  await page.getByText("Collections", { exact: true }).waitFor();
  assert.equal(await page.getByTestId("calendar-dot-2026-10-06-Zone 1").count(), 0);
  for (const day of ["13", "20", "27"])
    assert.equal(await page.getByTestId(`calendar-dot-2026-10-${day}-Zone 1`).count(), 1);
  await page.getByText("Collection history (1)", { exact: true }).click();
  await page.getByText("Recyc", { exact: true }).first().waitFor();
  assert.ok((await page.locator("body").innerText()).includes("Completed"));
  console.log(
    "Schedule UI passes: selected-date Collections, distinct routes, empty dates, zone guide and 8 responsive theme layouts.",
  );
}
