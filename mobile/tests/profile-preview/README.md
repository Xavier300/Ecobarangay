# Resident Profile and Awareness UI regression harness

Run `npm run test:profile:ui` from `mobile`. This builds the real Profile components with React Native Web and exercises them using Playwright against an ephemeral localhost server. The repository's existing root Vite/Playwright dependencies and the mobile dependencies must be installed. Chrome defaults to the Windows installation; set `CHROME_PATH` for another supported local Chrome executable.

The same harness also renders Awareness with `?screen=awareness`. Its regression checks cover accordion expansion/accessibility, local waste search, offline guides and source-link messages, stable weekly tips, Quick Action callbacks, link success/failure and light/dark phone/tablet layouts. Links and contact dialogs are captured by test-only adapters rather than opening external pages or invoking phone UI.

Auth, Supabase, image-picker and password-recovery adapters are isolated fixtures. They do not access a real account, send email or upload photos. Real UI components, theme persistence, navigation callbacks and the existing compliance history presentation are exercised. Native module adapters are test-only; this harness is not an Expo route or production entry point.

The test produces `dist/` and `.screenshots/` in this directory. Both are ignored generated artifacts and can be removed after review. Native device checks remain necessary for camera/gallery, keyboard/safe-area behavior and actual account synchronization.
