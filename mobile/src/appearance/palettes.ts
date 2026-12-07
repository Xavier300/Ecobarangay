export type ThemeMode = "light" | "dark";
const appBackground = "#164523";

const colors = {
  green: "#3fa668",
  greenDark: "#14351f",
  greenDeep: "#0a1a10",
  forest: "#183b1c",
  forestMid: "#214622",
  forestSoft: "#2f7a4b",
  lime: "#9ee82f",
  limeSoft: "#c3f58c",
  emerald: "#56c982",
  background: appBackground,
  surface: "rgba(255,255,255,0.09)",
  surfaceStrong: "rgba(255,255,255,0.13)",
  surfaceSoft: "rgba(255,255,255,0.065)",
  ink: "#ffffff",
  muted: "rgba(255,255,255,0.68)",
  border: "rgba(255,255,255,0.15)",
  borderStrong: "rgba(255,255,255,0.22)",
  danger: "#ffe4e6",
  dangerSurface: "rgba(127,29,29,0.32)",
  warning: "#fde68a",
};

const residentColors = {
  background: appBackground,
  surface: "rgba(255,255,255,0.075)",
  surfaceSoft: "rgba(255,255,255,0.045)",
  ink: "#ffffff",
  muted: "rgba(236,249,239,0.72)",
  border: "rgba(216,249,224,0.15)",
  green: "#c3f58c",
  greenDark: "#0b3520",
  greenSoft: "rgba(114,218,145,0.14)",
  mint: "#a7eac0",
  orange: "#f97316",
  danger: "#ffb4b8",
  warning: "#f59e0b",
};

const authColors = {
  forest: appBackground,
  panelStart: "rgba(255,255,255,0.18)",
  panelMiddle: "rgba(255,255,255,0.085)",
  panelEnd: "rgba(255,255,255,0.11)",
  panelBorder: "rgba(255,255,255,0.19)",
  panelHighlight: "rgba(255,255,255,0.12)",
  control: "rgba(255,255,255,0.10)",
  controlBorder: "rgba(255,255,255,0.19)",
  placeholder: "rgba(255,255,255,0.55)",
  subtitle: "rgba(255,255,255,0.76)",
  label: "rgba(255,255,255,0.91)",
  footer: "rgba(255,255,255,0.065)",
  limeStart: "#b9ed7b",
  limeEnd: "#9ee82f",
  buttonInk: "#14301a",
};

export const darkPalette = { appBackground, colors, residentColors, authColors };
export const lightPalette: typeof darkPalette = {
  appBackground: "#edf6ee",
  colors: {
    ...colors,
    background: "#edf6ee",
    green: "#27784a",
    greenDark: "#14351f",
    greenDeep: "#0a1a10",
    forest: "#e4f1e6",
    forestMid: "#d8ebdc",
    forestSoft: "#2f7a4b",
    limeSoft: "#326b12",
    emerald: "#28764a",
    surface: "rgba(255,255,255,0.78)",
    surfaceStrong: "#ffffff",
    surfaceSoft: "rgba(255,255,255,0.55)",
    ink: "#153822",
    muted: "#486151",
    border: "rgba(34,86,49,0.18)",
    borderStrong: "rgba(34,86,49,0.32)",
    danger: "#9b2634",
    dangerSurface: "#fcebed",
    warning: "#855600",
  },
  residentColors: {
    ...residentColors,
    background: "#edf6ee",
    surface: "rgba(255,255,255,0.78)",
    surfaceSoft: "rgba(255,255,255,0.55)",
    ink: "#153822",
    muted: "#486151",
    border: "rgba(34,86,49,0.18)",
    green: "#226739",
    greenSoft: "#dcefd6",
    mint: "#276c48",
    danger: "#9b2634",
    warning: "#855600",
  },
  authColors: {
    ...authColors,
    forest: "#edf6ee",
    panelStart: "rgba(255,255,255,0.90)",
    panelMiddle: "rgba(255,255,255,0.60)",
    panelEnd: "rgba(255,255,255,0.80)",
    panelBorder: "rgba(34,86,49,0.20)",
    panelHighlight: "rgba(255,255,255,0.75)",
    control: "rgba(255,255,255,0.85)",
    controlBorder: "rgba(34,86,49,0.28)",
    placeholder: "#5b7163",
    subtitle: "#486151",
    label: "#153822",
    footer: "rgba(255,255,255,0.65)",
  },
};

// Remaining decorative literals retain their exact dark-mode appearance.
export function themeLiteral(mode: ThemeMode, value: string, usage: "text" | "surface" | "border") {
  if (mode === "dark") return value;
  const lower = value.toLowerCase().replace(/\s/g, "");
  if (usage === "text") {
    if (["#fff", "#ffffff"].includes(lower)) return lightPalette.colors.ink;
    const rgba = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(lower);
    if (rgba && [rgba[1], rgba[2], rgba[3]].every((channel) => Number(channel) >= 220))
      return `rgba(21,56,34,${Math.max(0.72, Number(rgba[4]))})`;
    if (["#b9ed7b", "#c3f58c", "#9ee82f", "#a7eac0"].includes(lower))
      return lightPalette.colors.limeSoft;
    if (["#ffe4e6", "#ffb4b8"].includes(lower)) return lightPalette.colors.danger;
    if (["#fde68a", "#f59e0b"].includes(lower)) return lightPalette.colors.warning;
    if (
      /^#[a-f0-9]{6}$/.test(lower) &&
      [1, 3, 5].every((index) => parseInt(lower.slice(index, index + 2), 16) >= 180)
    )
      return lightPalette.colors.muted;
  }
  if (usage === "surface" && ["#164523", "#103920", "#092d1c"].includes(lower))
    return lightPalette.appBackground;
  if (usage === "surface" && /^rgba\(10,(26|31),1[08],/.test(lower))
    return "rgba(255,255,255,0.92)";
  if (usage === "surface") {
    const rgba = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(lower);
    if (
      rgba &&
      [rgba[1], rgba[2], rgba[3]].every((channel) => Number(channel) <= 60) &&
      Number(rgba[4]) >= 0.25
    )
      return `rgba(255,255,255,${rgba[4]})`;
  }
  if (usage === "border" && lower.startsWith("rgba(255,255,255,"))
    return lightPalette.colors.border;
  return value;
}
