import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { isValidPhoneNumber, normalizePhoneNumber } from "./phone.ts";

test("registration phone input keeps only the first eleven digits", () => {
  assert.equal(normalizePhoneNumber("0917 123-4567"), "09171234567");
  assert.equal(normalizePhoneNumber("0917123456789"), "09171234567");
  assert.equal(normalizePhoneNumber("09abc17"), "0917");
});

test("registration accepts exactly eleven digits", () => {
  assert.equal(isValidPhoneNumber("1234567"), false);
  assert.equal(isValidPhoneNumber("09171234567"), true);
  assert.equal(isValidPhoneNumber("639171234567"), false);
  assert.equal(isValidPhoneNumber("0917123456"), false);
  assert.equal(isValidPhoneNumber("123456"), false);
  assert.equal(isValidPhoneNumber("0917123456789"), false);
  assert.equal(isValidPhoneNumber("0917 123 4567"), false);
});

test("all mobile phone editors enforce the native eleven-character cap and normalize input", () => {
  for (const path of [
    "../app/register.tsx",
    "../components/CompleteResidentProfile.tsx",
    "../resident/PersonalInformation.tsx",
  ]) {
    const source = readFileSync(new URL(path, import.meta.url), "utf8");
    assert.match(source, /maxLength=\{MAX_PHONE_DIGITS\}/, path);
    assert.match(source, /setPhone\(normalizePhoneNumber\(value\)\)/, path);
  }
});

test("excess pasted digits are removed and normalization remains stable", () => {
  const trimmed = normalizePhoneNumber("091712345678901234567890");
  assert.equal(trimmed, "09171234567");
  assert.equal(normalizePhoneNumber(trimmed), trimmed);
  assert.equal(normalizePhoneNumber(""), "");
  assert.equal(normalizePhoneNumber("letters only"), "");
});
