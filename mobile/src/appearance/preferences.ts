import type { ThemeMode } from "./palettes";
const key = "ecobarangay_mobile_theme_v1";
export function readThemeMode(): ThemeMode {
  try {
    return localStorage.getItem(key) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}
export function saveThemeMode(mode: ThemeMode) {
  localStorage.setItem(key, mode);
}
