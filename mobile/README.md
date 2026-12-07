# EcoBarangay mobile

One Expo application for residents and waste collectors. It uses the same Supabase project as the existing web application. Admin and official accounts see a message directing them to their web portals.

## Latest Android APK

**[Download EcoBarangay version 1.0.0 (Android version code 8)](https://expo.dev/artifacts/eas/YLpleu-UZ_7T1aSxoiBHaA5DSFzauerFG0gvr3aI384.apk).** [EAS Build](https://expo.dev/accounts/xave23/projects/ecobarangay-mobile/builds/5e08a35c-ae23-4e74-83af-3cfdaa90bd4c) completed October 10, 2026 using the existing package/signing key, latest mobile changes and matching Firebase project ecobarangay-71ee5. FCM V1 credentials are uploaded and assigned in EAS; the private key is outside the app source. Version 7 was canceled because it used the previous Firebase project. Install version 8 over the previous APK, sign in as a Resident/Collector and allow notification permission. Backend push dispatch is deployed and credential validation passes, but actual phone registration/delivery and foreground/background/terminated tap handling still need physical-device testing.

The previous version-code-6 build included offline access/saved actions and Light/Dark modes but predates the latest notifications, Awareness, Profile and Self-Compliance improvements. Use version 8 for current functionality.

## Eco Tips & Awareness

Resident Awareness now has Guides and Laws & Reporting tabs. Its 16-item household catalog, expandable segregation/preparation/special-waste guides and Philippine-week-based Tip of the Week are bundled and usable offline. Quick Actions open the existing schedule, Self-Compliance and reporting screens; Contact Barangay shows existing guidance because no contact number is configured. Both residual educational groups retain the canonical Resid code, and local recycling acceptance remains conditional. Unknown items are never automatically classified.

Legal summaries distinguish original statutory base penalties from current adjusted/local fines, with full-text links for RA 9003, RA 9275 and RA 11898. External links need internet; the footer makes no claim of official review approval. Reload current source in Expo Go to see the screen. Version-code-6 APK users need an updated build.

Run `npm test` for pure content/search/week-boundary checks and `npm run test:resident:ui` for the isolated real-component Profile/Awareness UI regression. Device keyboard, TalkBack, external browser opening and actual navigation still require physical-device verification.

## Run the development app

From `mobile/`, run `npm install` and `npm start`, then open the project in Expo Go or an Android/iOS simulator. The Supabase URL and publishable key are centralized in `src/supabase/client.ts`; optional `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` variables can override them. Never put a service-role key or CCTV credential in an `EXPO_PUBLIC_` variable.

Expo Go skips native push initialization before importing `expo-notifications`, which throws on Android Expo Go. In-app Alerts and the existing Realtime refresh remain available. Native push registration and notification-tap handling load only in installed/development builds. If an older cached bundle shows an `expo-notifications` error followed by an ExpoRoot/default-export error, reload Expo Go; if needed restart from `mobile/` with `npx expo start --go --clear` and scan the fresh QR code.

## Google sign-in setup

The mobile sign-in screen uses the existing Google provider in the shared Supabase project. The hosted Auth redirect allowlist includes `ecobarangay://login` and `ecobarangay:///login`, declared in `supabase/config.toml`. These callbacks match the native scheme defined in `app.json`; both the OAuth request and browser session use the same Expo-generated login URL. For another Supabase project, add these callbacks under Authentication → URL Configuration → Redirect URLs. A missing allowlist entry falls back to the project's Site URL, which may still be localhost during development. Expo Go uses a temporary `exp://` development URL, so use the installed APK or a development build when testing the stable mobile redirect. Keep the Google client secret in Supabase only.

## Push notifications

The Mobile Alerts Review is implemented for Resident and Collector. Alerts offer unread/category filters, grouped Philippine timestamps, priority, related-record opening, full details and local Dismiss/Undo/Restore. A successful open marks the alert read; unavailable records stay unread. Resident report details retain every Official note, including hazardous history after resolution. Form reviews use their recorded review time. Profile's shortcut is named Alerts. Read/dismiss preferences stay on this phone and are account-specific; no server-backed notification history or cross-device preference sync was added.

Online alert taps recheck identity/role and query existing RLS-protected records. Offline taps can open only authorized data already saved on this phone. Existing shared Realtime, foreground and pull-to-refresh reloads remain in use. Reload Expo Go for in-app changes; an older installed APK requires rebuilding. Native push remains unavailable in Expo Go.

The notification backend was deployed on October 9 after user authorization: push token registration, private jobs/receipts, event triggers and protected dispatch-push-notifications are active. On October 10, the existing Cron interval was reduced from one minute to 10 seconds after measured queue delays of 20–45 seconds; successive live runs succeeded with HTTP 200. Push messages use high delivery priority. Scheduler waiting should be about 0–10 seconds plus provider/network/phone delays. The higher frequency increases dispatcher invocations sixfold. The dispatcher credential is in Edge secrets and Supabase Vault, not app configuration. Live checks confirmed HTTP 200 from the authenticated dispatcher, HTTP 401 without its secret, successful Cron dispatch and denied client access to the outbox. On October 10, FCM V1 credentials for ecobarangay-71ee5 were uploaded and assigned in EAS; an authenticated FCM validation-only request returned HTTP 200 without sending a notification. Matching Firebase client configuration for com.ecobarangay2026 is in google-services.json and app.json. A phone is registered, Expo delivery receipts returned ok, and the user confirmed notifications work on the Xiaomi 13 Ultra. Tap navigation remains unverified. The private service-account key remains outside the source and app bundle.

Checks: `npm test` (119 tests), `npm run typecheck`, `npm run lint` (existing AuthProvider warning), Android Expo export, and `npm run test:resident:ui` pass. Browser fixtures test real report/form/schedule/announcement views, read/error behavior, local dismissal persistence/Undo/restore, filters and responsive themes; they do not establish physical-device push, native accessibility, live Realtime or production Collector review/RLS behavior.

Illegal-dumping report reviews now use Pending, For Action, Hazardous and Complied / Resolved. Profile → History → View report details and history shows the latest Official explanation and every stored decision, including the original Hazardous classification after resolution. Each new review generates its own in-app Alert with report reference, notes and update time. Realtime refreshes report/history data while online. These report views require a new APK beyond version code 6; Expo Go can reload the current source when its dependencies are compatible. The report-history migration is already applied; background push still needs the setup below.

Resident and Collector builds register an Expo push token after the signed-in user grants notification permission. Tokens are stored through the owner-scoped `register_push_token` RPC; the mobile client cannot write another user's token or read the server outbox. Signing out removes the current token when online. Tapping a notification opens the role's existing Alerts screen, and foreground notifications display with sound.

Pushes cover published announcements, report status changes, Self-Compliance submissions/reviews, collection schedule changes, and today/tomorrow collection reminders. Database triggers add durable, deduplicated jobs to `push_notification_jobs`. The `dispatch-push-notifications` Edge Function claims jobs, sends them through Expo Push Service, checks receipts, retries temporary failures, and removes `DeviceNotRegistered` tokens.

Backend setup (steps 1–4 completed on October 9; Android credentials/device verification still pending):

1. Apply `supabase/migrations/20261009160000_mobile_push_notifications.sql`.
2. Generate a long random value and save it as the Supabase Edge Function secret `PUSH_DISPATCH_SECRET`; never put it in an `EXPO_PUBLIC_` variable.
3. Deploy `dispatch-push-notifications`. Its gateway JWT check is disabled because scheduled calls use the separate `x-push-secret` header; the function rejects requests without that secret.
4. In Supabase Cron, the existing HTTP job now runs every `10 seconds` and sends `POST` to the deployed function with header `x-push-secret: <PUSH_DISPATCH_SECRET>` read from Vault. Do not create a duplicate job. The same protected call can be used manually for a smoke test.
5. Configure Android FCM V1 credentials in EAS. Configure APNs credentials for iOS builds. These credentials belong in EAS/Apple/Firebase, not this repository.
6. Build and install a new development/preview/production binary. Android remote push is not available in Expo Go, and the existing version-code-6 APK does not contain `expo-notifications`.

Test permission grant/denial, sign-in/out, each event type, foreground/background/terminated delivery, and tap navigation on a supported physical device or emulator/simulator. Expo Push Service is best-effort; the in-app Alerts feed remains the authoritative history.

## Report GPS and map troubleshooting

On Android in Expo Go, turn on the phone's Location service and allow Expo Go location access while using the app (enable precise location when offered). Use GPS requests a fresh high-accuracy fix, shows progress, and stops its location watcher after the first fix, a 25-second timeout, an error, or leaving the screen. Permission errors appear beside the GPS button; permanently denied permissions offer a settings shortcut. Android can also prompt to enable network-assisted positioning.

GPS coordinates and map tiles are separate: coordinates remain attached even if a map cannot load. ReportScreen now uses OpenStreetMap with bundled Leaflet in an Expo-compatible WebView. Tap the map or drag the marker to adjust the report location. No Google Maps key is required. Map tiles need internet access; Open location in Maps is always available once coordinates are captured. A loading timeout or map error offers Retry map without clearing the GPS tag. If needed, try another network and reload Expo Go. To clear the development bundle cache, run `npx expo start --clear` from `mobile/`.

The replacement uses react-native-webview 13.16.1, the compatible version for Expo SDK 57. Reload Expo Go after dependency installation. Previously built APKs need a new build to include WebView. Leaflet's license is in assets/licenses/leaflet.txt. Phone permissions, GPS reception and native WebView/real tile connectivity still require a physical-device check.

## Light and dark modes

Choose **Light** or **Dark** under **Profile → Settings → Appearance** in either the Resident or Collector app. The control is available only after sign-in and is not shown on the public Get Started screen. Dark is the default. Light uses a pale green background and white glass panels; Dark keeps the glossy forest-green design. The setting is stored on this phone, works offline and survives restarts/sign-out. Changing it keeps open forms, password visibility and saved actions intact.

Android version code 6 includes the added `expo-system-ui` module and native appearance configuration; older APKs need updating. Test both modes on Android/iOS, including profile controls, keyboard, native dialogs and status/navigation bars. The browser previews cover app layout and state preservation, but not these native details. An iOS build has not been produced for these changes.

## Offline use

Resident Self-Compliance now guides a pre-collection declaration through **Collection → Household Information → Waste Declaration → Review & Submit**. Declare/History switches and the embedded segregation guide retain your draft. Official schedule details show date/time/zone/accepted waste/status; **Different Collection Date** uses the existing manual-declaration rules and does not promise a pickup. Native date selection uses the SDK-compatible system picker; browser previews use a calendar input. Reload Expo Go after dependency installation. Older installed APKs need a new build to include this module.

The form pre-fills an owner-readable saved household address/purok when available, falling back to a clearly labeled latest declaration address. Assigned zone is read-only. Address edits affect only the declaration. Category selections retain the original database codes and specific-item/Others format. Special Waste opens existing Awareness guidance. Inline validation and review confirmation preserve entries on errors; the existing backend still enforces schedule/date/zone restrictions and one declaration per collection date.

History displays **Awaiting Review**, **Verified** and **Needs Correction** as presentation labels, with real reviewer comments, update dates and recorded weights. Filters include locally saved declarations. **Saved on This Device / Waiting to Sync / Syncing / Sync Failed** are distinct from **Declaration Submitted**. Local entries support error/details, targeted retry and confirmed removal through the existing queue. A confirmed save remains confirmed if history refresh fails. Verification and measured weight do not automatically complete a pickup: only schedule-level completion currently exists, and individual household collection outcomes are not separately tracked. Corrections/resubmission and missed-collection reporting require separate approval.

Validation includes 125 mobile tests, TypeScript/lint, Android export and the shared real-component browser UI regression. Physical Android/iOS date picking, keyboard/safe areas/TalkBack, authenticated Official review and airplane-mode/reconnect delivery still require device checks. No APK was rebuilt or web app deployed for these changes.

Sign in and let Home finish loading while online once. The app then opens the previously verified Resident/Collector account and its saved data without internet for up to seven days since successful verification. The offline banner shows when the data was saved. Use Saved actions to inspect, retry or remove pending/failed submissions.

Reports and photos, compliance forms, collector reviews and collection-completion updates can be saved offline. They remain on this phone after restarting the app and sync after reconnecting and re-verifying the account. Keep the app open to finish syncing; background delivery is not guaranteed. A pending item is not a confirmed server submission. If an assignment changes or a compliance date passes before syncing, the server can reject the item and it stays visible for review. Sync or explicitly remove saved actions before signing out.

New sign-ins, registration, password/profile changes, fresh remote images and map tiles require internet. GPS coordinates may still be captured if the phone has a location fix. Admin/Official accounts use their web portals and have no offline portal access.

Android version code 6 includes the SDK-compatible `expo-network` module and offline code; older APKs need updating and iOS still needs rebuilding. Test on a real phone: load Home online, enable airplane mode, restart the app, save a report with a photo and a future-date compliance form, restart again, disable airplane mode and keep the app open. Verify each item arrives once and the pending count clears. Repeat with Collector completion/review actions and an assignment conflict. Automated checks do not replace native-device and authenticated RLS verification.

## Current milestone

Collector Home includes Resident Compliance Forms with approval/disapproval and pending-form alerts. Linked submissions reach the assigned schedule's collector. Manual-date submissions reach collectors with explicit review coverage in `collector_zone_assignments` or a Scheduled collection in the resident's registered zone; they remain visible to officials. Coverage is managed by admins or officials with schedules.manage and must reference an actual active Collector account. A manual date does not confirm pickup. Reload Expo Go and refresh Collector Home after coverage changes. Existing APKs need the updated build to use this inbox query.

Resident screens now match the login's forest-green glossy style: white text, emerald/lime accents, compact pill actions, rounded floating cards and a floating navigation dock. The backdrop uses a subtle forest gradient and faint curved/botanical details, without rectangular blur panels. Android elevation/glow shadows remain disabled. Announcement previews can expand to show the full text, and transitions respect Reduce Motion. This uses existing Expo components, so it can be reloaded in Expo Go without installing a new native module.

Email/password and Google sign-in, resident registration, persistent sessions, live role lookup, and role-based route protection are implemented. Resident screens now include collection calendar, illegal dumping report with photo/GPS and movable marker, Self-Compliance form and review history, Eco Awareness guidance, notifications, and profile. The resident experience uses a light card-based design with a forest-green Home hero, collection calendar, report evidence/GPS panels, notification cards, profile statistics, and a five-item bottom navigation. The design remains connected to live Supabase data rather than hard-coded sample content. Resident household-waste recording is no longer exposed in the Expo UI; historical measurements remain readable. Collector screens include assigned collections, compliance approval/disapproval for forms linked to the collector's schedules, approved-household details, completion updates, history, notifications, and profile. Collector and authentication screens share the selected Light/Dark appearance; Dark retains the existing EcoBarangay styling.

The mobile app uses the existing Supabase tables, storage bucket, and waste RPCs. Supabase RLS grants collectors compliance review access only for forms tied to their assigned schedules; database triggers prevent them from editing resident declarations or resetting decisions. Maps use `react-native-maps`; Android standalone builds may need a Google Maps API key configured through Expo before map tiles display. Test report upload, GPS, Google login, compliance review, collection updates, and RLS with real resident and collector accounts on a device before release.

Run `npm run typecheck`, `npm run lint`, and `npm test` to check the code. A device test with accounts for each role is still required before treating the login flow as fully verified.
