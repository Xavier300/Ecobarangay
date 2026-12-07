# GPS-tagged illegal-dumping report map

Implemented October 12, 2026 in the existing Official Reports → Report Details interface.

## Behavior and data flow

Resident GPS still uses the existing permission request and first-location-fix workflow. The phone location is a starting point: residents are told to drag the marker or tap where the incident happened before submission. An attached-location message includes six-decimal coordinates. Manual street/landmark reporting remains supported when both coordinates are null. Coordinates are validated before durable offline saving and before online insertion/photo upload: finite numbers within latitude ±90 and longitude ±180, a complete pair, and no 0,0 default. Offline reports retain the exact selected pair during synchronization; invalid old queued values fail validation rather than acquiring fabricated coordinates.

Supabase already has reports.latitude and reports.longitude (numeric). Existing authenticated, RLS-protected report hydration selects those fields and now retains them through eb_reports and normReport. No schema, migration, policy, Edge Function, role or zone changes were required. Read-only production inspection confirmed those columns, enabled report RLS and seven existing valid GPS-tagged reports without retrieving their private coordinates. Existing report policies require active accounts and allow an owner or authorized Admin/Official to read a report. This remains the existing single-barangay permission model; no new multi-barangay tenant mechanism was introduced.

Report Details includes “Reported Incident Location” with a real Leaflet 1.9.4 map and OpenStreetMap tiles. The exact submitted pair determines the map center and red SVG marker. Zoom controls, keyboard marker activation, touch zoom and drag/pan are available. The popup displays the incident label, latitude and longitude using textContent. Coordinate text uses six decimals; the Google Maps link retains full numeric precision and opens a new tab safely. Missing, malformed, partial, out-of-range and 0,0 coordinates show “Location not available,” with no tile requests or Maps link.

Maps initialize after the existing modal becomes visible. Changing reports or closing the modal removes the previous map, observer and timer. ResizeObserver calls invalidateSize without moving the submitted marker. A 15-second slow-load message and tile-error message preserve the marker/coordinates/link; Retry reloads the tile layer. Revoked frontend Reports permissions close the modal, and existing Supabase RLS continues enforcing record access.

The Official interface identifies coordinates as resident-submitted evidence requiring verification and explains that OpenStreetMap receives map-area/network requests. Only tile addresses are sent to OSM; report names, descriptions, photos and IDs remain local to the protected details interface. Tiles use HTTPS, visible attribution, browser caching and an origin Referer. Automated tests intercept every tile request and do not download provider tiles. Follow the [OSMF tile policy](https://operations.osmfoundation.org/policies/tiles/) when changing providers or usage. The library follows the existing [Leaflet documentation](https://leafletjs.com/reference.html); the pinned 1.9.4 build is reused from the mobile app rather than adopting the newer alpha API.

## Files changed

- public/db.js and public/official.html: preserve coordinates and integrate into existing Report Details, keeping review/history/photo/PDF behavior.
- public/official-report-map.js and public/official-report-map.css: map lifecycle, red pin, popup, responsive styling, error/retry and Google Maps link.
- mobile/src/shared/reportMap.ts: shared coordinate and submission validation.
- mobile/src/resident/ReportScreen.tsx: incident-location instructions and attached-location feedback.
- mobile/src/services/resident.ts and mobile/src/offline/actions.ts: validate before upload/insert or offline saving.
- scripts/sync-report-map.mjs and package.json: generate the web validator and self-hosted Leaflet assets during the existing prebuild.
- public/report-location.js; public/vendor/leaflet/leaflet.js, leaflet.css and LICENSE.txt: generated/shared runtime assets and existing license.
- tests/official-report-map-browser.test.mjs; mobile/src/shared/reportMap.test.mjs, mobile/src/services/residentReport.test.mjs, mobile/src/offline/actions.test.mjs; supabase/tests/report-status-workflow.test.mjs: functional regression coverage.
- PROJECT_CONTEXT.md and ARCHITECTURE.md: current feature documentation.

## Verification

- All 154 mobile tests passed, including actual submission payload retention, rejection before upload/insert and offline coordinate retention/sync.
- Mobile/root TypeScript and mobile lint passed. Mobile lint retains the existing AuthProvider Fast Refresh warning.
- Real Leaflet browser checks passed at 320, 390, 768 and 1280 pixels: coordinate hydration/normalization, different report locations, red pin, safe popup, exact Maps URL, zoom/pan, modal resizing, cleanup, permission denial, invalid/missing GPS, slow/error tiles and retry.
- Ten isolated report database tests passed, including coordinate storage and owner/authorized Official reads, denied other-Resident/Official reads, anon denial and the existing review/history workflow.
- Eight focused web regression checks passed: report review/history at four widths, role access, inline syntax, filtered/paginated export authorization and four real PDF downloads.
- Pages production build and Android Metro bundle export passed. Existing unrelated announcement Notify timing fixture was not rerun for this task.

Published to the existing ecobarangay-web Cloudflare Pages production project as deployment **2a510494**. All eight runtime map/portal/library/license files returned HTTP 200 from https://ecobarangay-web.pages.dev and their SHA-256 hashes matched both public source and dist/pages output. Reload the Official portal with Ctrl+F5, then open Reports → View on a GPS-tagged report. No database deployment or paid map key is needed.

An end-to-end submission from a physical Android phone into a signed-in Official production session has not been exercised: the user has no connected test phone or demo sessions. Automated checks use controlled accounts/records and provider tiles. Mobile source changes require Expo reload or an updated APK; no APK rebuild was requested or performed in this task. No paid map API, key or database configuration is needed. Viewing the basemap requires internet access; coordinates and the external Maps link remain available when tile loading fails.

October 12 follow-up: report IDs are hidden from the Official Reports table/details/popup/selection labels and Reports PDF. IDs remain internal for record actions. All 12 focused checks, TypeScript and Pages build passed; the downloaded Reports PDF retains the final report details over 38 pages without report IDs.
