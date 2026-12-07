import { Platform } from "react-native";
import { darkPalette, lightPalette, themeLiteral, type ThemeMode } from "./appearance/palettes";
export function getAppTheme(mode: ThemeMode) {
  const palette = mode === "dark" ? darkPalette : lightPalette;
  const { colors, residentColors } = palette;
  const residentGlass = {
    backgroundColor: residentColors.surface,
    borderColor: residentColors.border,
    borderWidth: 1,
    shadowColor: "#00160b",
    shadowOpacity: Platform.OS === "android" ? 0 : 0.1,
    shadowRadius: Platform.OS === "android" ? 0 : 16,
    shadowOffset: { width: 0, height: Platform.OS === "android" ? 0 : 6 },
    elevation: 0,
  };

  const shadows = {
    glass: {
      shadowColor: "#00160b",
      shadowOpacity: Platform.OS === "android" ? 0 : 0.34,
      shadowRadius: Platform.OS === "android" ? 0 : 28,
      shadowOffset: { width: 0, height: Platform.OS === "android" ? 0 : 16 },
      elevation: 0,
    },
    glow: {
      shadowColor: colors.lime,
      shadowOpacity: Platform.OS === "android" ? 0 : 0.25,
      shadowRadius: Platform.OS === "android" ? 0 : 18,
      shadowOffset: { width: 0, height: Platform.OS === "android" ? 0 : 8 },
      elevation: 0,
    },
    authGlass:
      Platform.OS === "android"
        ? { elevation: 0 }
        : {
            shadowColor: "#00160b",
            shadowOpacity: 0.28,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 14 },
          },
    authGlow:
      Platform.OS === "android"
        ? { elevation: 0 }
        : {
            shadowColor: colors.lime,
            shadowOpacity: 0.22,
            shadowRadius: 17,
            shadowOffset: { width: 0, height: 8 },
          },
  };

  return {
    ...palette,
    mode,
    isDark: mode === "dark",
    residentGlass,
    shadows,
    backdrop: (mode === "dark"
      ? ["#164523", "#103920", "#092d1c"]
      : ["#edf6ee", "#e4f1e6", "#d7e9dc"]) as [string, string, string],
    literal: (value: string, usage: "text" | "surface" | "border") =>
      themeLiteral(mode, value, usage),
  };
}
export type AppTheme = ReturnType<typeof getAppTheme>;
