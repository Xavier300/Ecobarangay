import { ThemeContext } from "./useTheme";
import "expo-sqlite/localStorage/install";
import { useEffect, useState, type ReactNode } from "react";
import { Appearance, Platform } from "react-native";
import * as SystemUI from "expo-system-ui";
import { StatusBar } from "expo-status-bar";
import { getAppTheme } from "../theme";
import type { ThemeMode } from "./palettes";
import { readThemeMode, saveThemeMode } from "./preferences";

const themes = { light: getAppTheme("light"), dark: getAppTheme("dark") };
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setCurrentMode] = useState<ThemeMode>(readThemeMode);
  const [error, setError] = useState<string | null>(null);
  const theme = themes[mode];
  useEffect(() => {
    if (Platform.OS !== "web") Appearance.setColorScheme(mode);
    void SystemUI.setBackgroundColorAsync(theme.appBackground).catch(() => {});
  }, [mode, theme]);
  useEffect(
    () => () => {
      if (Platform.OS !== "web") Appearance.setColorScheme("unspecified");
    },
    [],
  );
  function setMode(next: ThemeMode) {
    try {
      saveThemeMode(next);
      setCurrentMode(next);
      setError(null);
    } catch {
      setError("Could not save appearance. Please try again.");
    }
  }
  return (
    <ThemeContext.Provider value={{ theme, setMode, error }}>
      <StatusBar style={theme.isDark ? "light" : "dark"} />
      {children}
    </ThemeContext.Provider>
  );
}
