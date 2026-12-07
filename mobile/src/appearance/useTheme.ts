import { createContext, useContext, useMemo } from "react";
import type { AppTheme } from "../theme";
import type { ThemeMode } from "./palettes";
export const ThemeContext = createContext<{
  theme: AppTheme;
  setMode: (mode: ThemeMode) => void;
  error: string | null;
} | null>(null);
// Theme changes update styles without remounting screens or clearing their form state.
export function useAppTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("ThemeProvider is missing.");
  return value;
}
export function useThemedStyles<T>(factory: (theme: AppTheme) => T) {
  const { theme } = useAppTheme();
  const styles = useMemo(() => factory(theme), [factory, theme]);
  return { ...theme, styles };
}
