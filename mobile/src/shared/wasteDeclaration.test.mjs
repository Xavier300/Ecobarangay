import { test } from "node:test";
import assert from "node:assert/strict";
import {
  declarationRemarks,
  wasteCategories,
  readDeclaration,
  declarationText,
} from "./wasteDeclaration.ts";

test("item quantities round-trip without counts for unchecked items or fabricated weights", () => {
  const raw = declarationRemarks(
    ["Recyc"],
    { Recyc: ["Plastic bottles", "Cardboard"] },
    "By the gate",
    {},
    { Recyc: { "Plastic bottles": "5", Cardboard: "3", Paper: "99" }, Bio: { Leaves: "10" } },
  );
  assert.deepEqual(readDeclaration(raw), {
    items: [
      { category: "Recyc", item: "Cardboard", quantity: 3 },
      { category: "Recyc", item: "Plastic bottles", quantity: 5 },
    ],
    remarks: "By the gate",
  });
  assert.match(declarationText(raw), /Cardboard — 3 items/);
  assert.match(declarationText(raw), /Plastic bottles — 5 items/);
  assert.ok(!declarationText(raw).includes("kg"));
  assert.equal(declarationText("Recyclable Waste: Cardboard"), "Recyclable Waste: Cardboard");
});
test("new declarations reject missing, zero, negative, fractional and unsafe counts", () => {
  for (const count of ["", "0", "-1", "1.5", "abc", "9007199254740992"])
    assert.throws(
      () =>
        declarationRemarks(
          ["Recyc"],
          { Recyc: ["Cardboard"] },
          "",
          {},
          { Recyc: { Cardboard: count } },
        ),
      /whole number greater than zero/,
    );
  const raw = declarationRemarks(
    ["Bio"],
    { Bio: ["Others"] },
    "",
    { Bio: "Banana stems" },
    { Bio: { Others: "01" } },
  );
  assert.match(declarationText(raw), /Others: Banana stems — 1 item/);
});
test("malformed versioned data cannot be interpreted as valid quantities", () => {
  for (const quantity of [0, -1, 1.2, "3", null])
    assert.throws(
      () =>
        readDeclaration(
          JSON.stringify({
            ecobarangay_declaration: 1,
            items: [{ category: "Recyc", item: "Cardboard", quantity }],
            remarks: "",
          }),
        ),
      /whole numbers/,
    );
  assert.throws(
    () =>
      readDeclaration(
        JSON.stringify({
          ecobarangay_declaration: 1,
          items: [{ category: "Bio", item: "Cardboard", quantity: 3 }],
          remarks: "",
        }),
      ),
    /Invalid/,
  );
});

test("specific declarations retain multiple categories/items and optional remarks", () => {
  assert.equal(
    declarationRemarks(
      ["Bio", "Recyc"],
      { Bio: ["Food scraps", "Leaves"], Recyc: ["Metal cans"], Spec: ["Batteries"] },
      "  Two bags  ",
    ),
    "Biodegradable Waste: Food scraps, Leaves\nRecyclable Waste: Metal cans\nAdditional remarks: Two bags",
  );
});

test("selected categories require valid specific items", () => {
  assert.throws(() => declarationRemarks(["Resid"], {}, ""), /Residual Waste/);
  assert.throws(() => declarationRemarks(["Spec"], { Spec: ["Food scraps"] }, ""), /Special Waste/);
  assert.equal(
    declarationRemarks(["Spec"], { Spec: ["Batteries"] }, " "),
    "Special Waste: Batteries",
  );
});

test("others is allowed in every category and preserves its specified description", () => {
  for (const { code, name } of wasteCategories) {
    assert.equal(
      declarationRemarks([code], { [code]: ["Others"] }, "", { [code]: "  Other\n waste  " }),
      `${name}: Others: Other waste`,
    );
  }
  assert.equal(
    declarationRemarks(
      ["Bio", "Recyc"],
      { Bio: ["Leaves", "Others"], Recyc: ["Others"] },
      "Two bags",
      { Bio: "Coconut husks", Recyc: "Aluminium trays" },
    ),
    "Biodegradable Waste: Leaves, Others: Coconut husks\nRecyclable Waste: Others: Aluminium trays\nAdditional remarks: Two bags",
  );
});

test("others requires a nonempty bounded description even with another selected item", () => {
  for (const text of [undefined, "", "  \n  "]) {
    assert.throws(
      () => declarationRemarks(["Bio"], { Bio: ["Leaves", "Others"] }, "", { Bio: text }),
      /Please specify.*Biodegradable Waste/,
    );
  }
  assert.throws(
    () => declarationRemarks(["Bio"], { Bio: ["Others"] }, "", { Bio: "x".repeat(121) }),
    /120 characters/,
  );
});

test("unselected others descriptions cannot leak into saved declaration details", () => {
  assert.equal(
    declarationRemarks(["Bio"], { Bio: ["Leaves"], Spec: ["Others"] }, "", {
      Bio: "Discarded text",
      Spec: "Other chemicals",
    }),
    "Biodegradable Waste: Leaves",
  );
});
