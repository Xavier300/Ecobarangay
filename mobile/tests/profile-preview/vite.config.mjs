import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const fixture = here("./fixtures.jsx");
export default defineConfig({
  root: here("./"),
  plugins: [react({ jsxImportSource: "react" })],
  optimizeDeps: { noDiscovery: true, include: ["react", "react-dom/client", "react-native-web"] },
  server: { host: "127.0.0.1", port: 5182, strictPort: true, fs: { allow: [here("../../../")] } },
  define: { __DEV__: true, "process.env.NODE_ENV": JSON.stringify("development") },
  resolve: {
    extensions: [
      ".web.tsx",
      ".web.ts",
      ".web.jsx",
      ".web.js",
      ".tsx",
      ".ts",
      ".jsx",
      ".js",
      ".json",
    ],
    alias: [
      {
        find: "./NativeSafeAreaProvider",
        replacement: here(
          "../../node_modules/react-native-safe-area-context/lib/module/NativeSafeAreaProvider.web.js",
        ),
      },
      {
        find: "./NativeLinearGradient",
        replacement: here(
          "../../node_modules/expo-linear-gradient/build/NativeLinearGradient.web.js",
        ),
      },
      {
        find: "react-native-safe-area-context",
        replacement: here("./safe-area.js"),
      },
      { find: /^react-native$/, replacement: here("./react-native.js") },
      { find: /^react$/, replacement: here("../../node_modules/react") },
      { find: /^react\/(.*)$/, replacement: here("../../node_modules/react") + "/$1" },
      { find: /^react-dom$/, replacement: here("../../node_modules/react-dom") },
      { find: /^react-dom\/(.*)$/, replacement: here("../../node_modules/react-dom") + "/$1" },
      { find: /.*\/auth\/(AuthProvider|passwordRecovery)$/, replacement: fixture },
      { find: /.*\/supabase\/client$/, replacement: fixture },
      { find: /.*\/services\/profilePhoto$/, replacement: fixture },
      { find: /.*\/services\/resident$/, replacement: fixture },
      { find: /.*\/offline\/actions$/, replacement: fixture },
      {
        find: /^(expo-router|expo-image-picker|expo-system-ui|expo-status-bar)$/,
        replacement: fixture,
      },
      { find: "expo-sqlite/localStorage/install", replacement: here("./empty.js") },
      { find: "expo-symbols", replacement: here("./symbols.js") },
      { find: "expo-font", replacement: here("./font.js") },
      { find: "@expo-google-fonts/material-symbols/400Regular", replacement: here("./font.js") },
    ],
  },
});
