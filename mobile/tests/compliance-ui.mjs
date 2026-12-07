import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
export async function checkCompliance(page, url) {
  await page.evaluate(() => localStorage.setItem("ecobarangay_mobile_theme_v1", "dark"));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${url}/?screen=compliance`);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const checkbox = (name) => page.getByRole("checkbox", { name, exact: true });
  await button("Continue").click();
  await page.getByText("Please choose an official collection schedule.", { exact: true }).waitFor();
  assert.equal(await page.getByRole("radio").count(), 3);
  assert.ok(await button("Earlier dates").isDisabled());
  await page.getByRole("radio").first().click();
  await button("Later dates").click();
  assert.equal(await page.getByRole("radio").count(), 3);
  await page.getByText(/^Selected collection:/).waitFor();
  await button("Later dates").click();
  assert.equal(await page.getByRole("radio").count(), 2);
  assert.ok(await button("Later dates").isDisabled());
  await page.getByRole("radio").last().click();
  await button("Earlier dates").click();
  await button("Earlier dates").click();
  await page.getByText(/^Selected collection:/).waitFor();
  await page.getByRole("radio").first().click();
  await page.screenshot({
    path: fileURLToPath(
      new URL("./profile-preview/.screenshots/compliance-collection.png", import.meta.url),
    ),
  });
  await button("Continue").click();
  assert.equal(
    await page.getByLabel("Household Address", { exact: true }).inputValue(),
    "123 Rizal Street",
  );
  assert.equal(await page.getByRole("textbox").count(), 1, "Zone and purok are read-only");
  await page.getByLabel("Household Address", { exact: true }).fill("");
  await button("Continue").click();
  await page.getByText("Please enter your household address.", { exact: true }).waitFor();
  await page.getByLabel("Household Address", { exact: true }).fill("My declaration-only address");
  await button("Previous").click();
  await button("Continue").click();
  assert.equal(
    await page.getByLabel("Household Address", { exact: true }).inputValue(),
    "My declaration-only address",
  );
  await button("Continue").click();
  await checkbox("Biodegradable Waste").click();
  await checkbox("Leaves").click();
  const square = await checkbox("Leaves").locator(":scope > div").first().boundingBox();
  assert.equal(square.width, square.height);
  assert.equal(square.width, 24);
  const leavesCount = page.getByLabel("Number of Items: Leaves (Biodegradable Waste)", {
    exact: true,
  });
  assert.equal(await leavesCount.inputValue(), "0");
  await leavesCount.fill("4");
  await leavesCount.fill("-1");
  assert.equal(await leavesCount.inputValue(), "4");
  await leavesCount.fill("2.5");
  assert.equal(await leavesCount.inputValue(), "4");
  await checkbox("Leaves").click();
  assert.equal(await leavesCount.count(), 0);
  await checkbox("Leaves").click();
  assert.equal(await leavesCount.inputValue(), "0");
  await leavesCount.fill("4");
  await checkbox("Others for Biodegradable Waste").click();
  await button("Continue").click();
  await page.getByText(/Please specify the other waste/).waitFor();
  await page.getByText(/Confirm that your waste is properly segregated/).waitFor();
  await page
    .getByLabel("Please specify other biodegradable waste", { exact: true })
    .fill("Banana stems");
  await page.getByLabel("Number of Items: Others (Biodegradable Waste)", { exact: true }).fill("2");
  await checkbox("Special Waste").click();
  await checkbox("Batteries").click();
  await page.getByLabel("Number of Items: Batteries (Special Waste)", { exact: true }).fill("3");
  await page.getByText(/Special waste may require separate handling/).waitFor();
  await button("View Segregation Guide").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Special Wastes", exact: true })
    .waitFor();
  await page.getByRole("dialog").getByRole("button", { name: "Go back", exact: true }).click();
  assert.equal(await checkbox("Batteries").getAttribute("aria-checked"), "true");
  await button("Clear Category: Special Waste").click();
  await page.getByLabel("Additional Remarks", { exact: true }).fill("Ready by the gate");
  await button("History").click();
  await button("Needs Correction").click();
  await page.getByText("Please separate bottles from residual waste.", { exact: true }).waitFor();
  await button("View Declaration: rejected-form").click();
  await page
    .getByText(/Individual household collection completion is not separately tracked/)
    .waitFor();
  assert.equal(await page.getByText(/Weight Recorded:/).count(), 0);
  await button("Verified").click();
  await page.getByText("Officially recorded: 4.50 kg", { exact: true }).waitFor();
  await button("Declare").click();
  assert.equal(
    await page.getByLabel("Additional Remarks", { exact: true }).inputValue(),
    "Ready by the gate",
  );
  await checkbox("Waste is segregated and ready").click();
  await button("Continue").click();
  await page.getByText(/Others: Banana stems/).waitFor();
  await page.screenshot({
    path: fileURLToPath(
      new URL("./profile-preview/.screenshots/compliance-review.png", import.meta.url),
    ),
  });
  await button("Submit Declaration").click();
  await page.getByText(/Confirm that the declaration is accurate/).waitFor();
  assert.equal(
    await page.evaluate(
      () => window.profileFixture.calls.filter((call) => call.operation === "declaration").length,
    ),
    0,
  );
  await checkbox("Confirm declaration accuracy").click();
  await page.evaluate(
    () =>
      (window.profileFixture.declarationError =
        "Your household already submitted a form for this collection date."),
  );
  await button("Submit Declaration").click();
  await page.getByText(/Your household already submitted/).waitFor();
  await page.getByText(/Others: Banana stems/).waitFor();
  await page.evaluate(() => {
    window.profileFixture.declarationError = null;
    window.profileFixture.refreshFailure = true;
  });
  await button("Submit Declaration").click();
  await page.getByText("Declaration Submitted", { exact: true }).waitFor();
  await page.getByText(/history could not refresh/).waitFor();
  const input = await page.evaluate(
    () => window.profileFixture.calls.find((call) => call.operation === "declaration").input,
  );
  assert.equal(input.scheduleId, "official-route");
  assert.deepEqual(input.wasteTypes, ["Bio"]);
  assert.equal(input.address, "My declaration-only address");
  assert.match(input.remarks, /Leaves.*Others: Banana stems/);
  assert.equal(input.ready, true);
  assert.equal(JSON.parse(input.remarks).items.find((i) => i.item === "Leaves").quantity, 4);
  assert.ok(!("reviewed_at" in input) && !("status" in input) && !("zone" in input));
  await button("New Declaration").click();
  await button("Different Collection Date").click();
  const date = page.getByLabel("Different Collection Date", { exact: true });
  const today = await date.getAttribute("min");
  await date.fill(today);
  await button("Continue").click();
  await button("Continue").click();
  await checkbox("Recyclable Waste").click();
  await checkbox("Paper").click();
  await page.getByLabel("Number of Items: Paper (Recyclable Waste)", { exact: true }).fill("5");
  await checkbox("Cardboard").click();
  await page.getByLabel("Number of Items: Cardboard (Recyclable Waste)", { exact: true }).fill("3");
  await checkbox("Plastic bottles").click();
  await page
    .getByLabel("Number of Items: Plastic bottles (Recyclable Waste)", { exact: true })
    .fill("5");
  await checkbox("Waste is segregated and ready").click();
  await button("Continue").click();
  await checkbox("Confirm declaration accuracy").click();
  await page.getByText(/Cardboard — 3 items/).waitFor();
  await page.evaluate(() => {
    window.profileFixture.queued = true;
    window.profileFixture.refreshFailure = false;
  });
  await button("Submit Declaration").click();
  await page.getByText("Saved on This Device", { exact: true }).waitFor();
  assert.equal(await page.getByText("Declaration Submitted", { exact: true }).count(), 0);
  await button("History").click();
  await button("Waiting to Sync").click();
  await button("Retry Now").waitFor();
  await page.evaluate(() => window.profileFixture.failSavedDeclaration());
  await page.getByText("Sync Failed", { exact: true }).waitFor();
  await button("View Error").click();
  await page
    .getByRole("alert")
    .filter({ hasText: "The collection date has already passed." })
    .waitFor();
  await button("Retry Now").click();
  await page.getByText("Waiting to Sync", { exact: true }).last().waitFor();
  await button("Remove Saved Submission").click();
  await page.evaluate(() =>
    window.profileFixture.alertButtons.find((item) => item.text === "Remove").onPress(),
  );
  await page.getByText("No declarations in waiting to sync.", { exact: true }).waitFor();
  for (const mode of ["dark", "light"]) {
    await page.evaluate((mode) => localStorage.setItem("ecobarangay_mobile_theme_v1", mode), mode);
    await page.reload();
    for (const width of [320, 390, 768, 1024]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      assert.ok((await button("Continue").boundingBox()).height >= 48);
      await button("History").click();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await button("Declare").click();
    }
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addStyleTag({
    content: 'div[dir="auto"]{font-size:20px!important;line-height:1.4!important}',
  });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  console.log(
    "Self-Compliance fixture UI passes: four-step drafts, household prefill/read-only zone, calendar/manual dates, inline errors, Others/special-waste guidance, review confirmation, canonical submission payload, duplicate/server error preservation, local-save distinction/removal, status/weight history and 8 responsive theme layouts.",
  );
}
