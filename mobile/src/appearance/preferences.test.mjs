import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { readThemeMode, saveThemeMode } from "./preferences.ts";
import { darkPalette, lightPalette, themeLiteral } from "./palettes.ts";
let values;
beforeEach(() => {
  values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
});
test("a first launch preserves the current dark design", () =>
  assert.equal(readThemeMode(), "dark"));
test("appearance survives restart and does not overwrite auth or offline records", async () => {
  values.set("sb-eb-mobile-auth", "auth");
  values.set("ecobarangay_offline_v1_queue:resident", "pending");
  saveThemeMode("light");
  const restarted = await import("./preferences.ts?restart");
  assert.equal(restarted.readThemeMode(), "light");
  saveThemeMode("dark");
  assert.equal(readThemeMode(), "dark");
  assert.equal(values.get("sb-eb-mobile-auth"), "auth");
  assert.equal(values.get("ecobarangay_offline_v1_queue:resident"), "pending");
});
test("invalid or unavailable preference storage recovers to dark mode", () => {
  values.set("ecobarangay_mobile_theme_v1", "unknown");
  assert.equal(readThemeMode(), "dark");
  localStorage.getItem = () => {
    throw Error("Storage unavailable");
  };
  assert.equal(readThemeMode(), "dark");
});
test("failed preference writes report failure rather than pretending the mode was saved", () => {
  localStorage.setItem = () => {
    throw Error("Storage full");
  };
  assert.throws(() => saveThemeMode("light"), /Storage full/);
});
function rgb(color, background) {
  if (color.startsWith("#")) return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  const values = color.match(/[\d.]+/g).map(Number);
  const alpha = values[3] ?? 1;
  const base = rgb(background, "#ffffff");
  return values.slice(0, 3).map((v, i) => (v / 255) * alpha + base[i] * (1 - alpha));
}
function contrast(foreground, background) {
  const luminance = (color) =>
    color
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const a = luminance(rgb(foreground, background)),
    b = luminance(rgb(background, "#ffffff"));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
test("both modes keep primary, secondary, link and error text readable", () => {
  for (const palette of [darkPalette, lightPalette])
    for (const color of [
      palette.colors.ink,
      palette.colors.muted,
      palette.colors.limeSoft,
      palette.colors.danger,
      palette.residentColors.green,
      palette.authColors.label,
      palette.authColors.subtitle,
    ])
      assert.ok(
        contrast(color, palette.appBackground) >= 4.5,
        `${color} on ${palette.appBackground}`,
      );
});
test("light mode removes dark panel literals while dark mode preserves them", () => {
  for (const color of ["#164523", "rgba(7,35,21,0.94)", "rgba(5,40,24,0.52)"]) {
    assert.equal(themeLiteral("dark", color, "surface"), color);
    assert.notEqual(themeLiteral("light", color, "surface"), color);
  }
  assert.equal(themeLiteral("light", "#d8e8dd", "text"), lightPalette.colors.muted);
  assert.equal(themeLiteral("light", "#ffe4e6", "text"), lightPalette.colors.danger);
});
test("appearance does not recolor shared zone indicators or primary button ink", () => {
  for (const mode of ["light", "dark"]) {
    assert.equal(themeLiteral(mode, "#14301a", "text"), "#14301a");
    assert.equal(themeLiteral(mode, "#f97316", "surface"), "#f97316");
  }
});
