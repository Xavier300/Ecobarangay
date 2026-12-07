# Official PDF export and declared item counts — October 12, 2026

Official Reports, Collection Schedules, Self-Compliance and Analytics now offer **Export PDF**. Downloads use locally bundled jsPDF 4.2.1, AutoTable 5.0.8 and openly licensed Noto Sans fonts. PDFs contain an EcoBarangay/Barangay Calatagan Proper, Virac, Catanduanes header, report title, Philippine generation time, filter summary, wrapping table cells, repeated headings and page numbers. Filenames use the Philippine calendar date. Administrator CSV exports remain unchanged.

Before export, the client verifies the current server-authenticated identity, Active status, single Admin/Official role and the relevant view/manage permission. It refreshes all authorized report, form, schedule, profile and role pages through existing RLS, then applies the existing section filters. Incomplete reads or changed counts fail rather than downloading a partial report. The final identity/permission check occurs after fonts load. Analytics Resident totals use verified Resident membership, not legacy role fallbacks. Compliance counts retain their existing all-submission-dates meaning, explicitly stated in the export header.

Resident Self-Compliance retains Bio, Recyc, Resid and Spec. Plastic bottles and Cardboard remain specific items within Recyclable Waste. Categories and specific items have square accessible checkboxes. Each selected specific item, including Others, has a Number of Items input. Digits and zero are accepted while editing; submission requires a positive safe whole number for each selected item. Unchecking removes the item count from the payload. Parent form state retains counts through step/guide/history navigation. No kilogram measurement is inferred.

## Storage and migration

**No Supabase migration or Edge Function deployment is required.** The actual compliance_forms table already has a text remarks column. New declarations serialize a versioned envelope into that existing column:

    {"ecobarangay_declaration":1,"items":[{"category":"Recyc","item":"Cardboard","quantity":3}],"remarks":"Resident's optional remarks"}

The waste_types column retains the existing classification codes. The shared formatter decodes the envelope into readable category/item/count lines for Resident review/receipt/history, locally saved declarations, Collector review and Official details/PDF exports. Legacy plain remarks remain unchanged; missing old counts are never replaced with invented values. Structured details are validated before entering the offline queue and again by the mobile submission service. This adds application-level validation; it does not add a database quantity constraint or change the existing policy that authorized Residents can submit free-text remarks.

The versioned string survives the existing offline queue and uses the same authorized insert and stable operation ID. Existing review guards continue protecting Resident fields, including remarks. No production forms, measurements, schedules, roles, permissions or zone records were changed.

## Deployment and use

The web changes are published to the existing ecobarangay-web Pages project as deployment `cd154ff7`. Production official.html, db.js, the PDF/quantity helpers, both PDF library bundles and both fonts returned HTTP 200 with SHA-256 matching source and build. Refresh the Official portal with Ctrl+F5 before using Export PDF. Mobile source is updated: reload the current Expo Go bundle; installed APKs need rebuilding/reinstallation to include the controls and formatter. Older installed clients may display the new remarks envelope literally until updated. An APK was not rebuilt for this task.

## Verification and limits

- Mobile TypeScript and lint passed; lint retains the existing AuthProvider Fast Refresh warning.
- All **149 mobile tests** passed, including count round-trip, invalid values, legacy records, authorized insert shape and offline synchronization.
- Real-component browser fixtures passed square selection, numeric controls, multiple items, draft navigation, review, local-save/history distinctions, and responsive light/dark layouts. These are controlled fixtures, not real-phone or live-account acceptance tests.
- Root TypeScript and Pages build passed; Android production bundle export passed.
- PDF tests downloaded all four real PDF files. A 140-record long-text fixture generated 42 pages; inspection verified the last record, exclusion by zone, Unicode names, headers/page numbers and text within page bounds. The actual helper was used, not renamed CSV content.
- Export tests cover section filters, single-role/Active/permission restrictions, and complete pagination beyond 1,000 records.
- All 17 existing isolated compliance database checks passed.
- The broader web run passed **89 of 90** checks. The independent announcement Notify browser fixture remains intermittent on retry/close timing, as in earlier project work; its production code was not changed for this task. No successful full-suite claim is made.
- npm audit lists seven high-severity advisories in existing development/transitive chains (brace-expansion, env-runner, miniflare, nitro, sharp, source-map-js, undici), with none listed for the added jsPDF/AutoTable packages. No unrelated dependency upgrade was attempted.
- Native Android keyboard/accessibility, real-device offline reconnect, and signed-in production PDF acceptance require user-device checks. No production test submissions or review decisions were made.

## Exact application, build and test files changed

Paths are relative to D:\Downloads\Capstone:

- package.json
- package-lock.json
- public/official.html
- public/db.js
- public/official-pdf.js
- public/waste-declarations.js (generated)
- public/vendor/pdf/jspdf.umd.min.js (generated dependency copy)
- public/vendor/pdf/jspdf.plugin.autotable.min.js (generated dependency copy)
- public/vendor/pdf/jspdf-LICENSE.txt
- public/vendor/pdf/autotable-LICENSE.txt
- public/vendor/fonts/NotoSans-Regular.ttf
- public/vendor/fonts/NotoSans-Bold.ttf
- public/vendor/fonts/NotoSans-LICENSE.txt
- scripts/sync-collection-dates.mjs
- scripts/sync-official-pdf.mjs
- mobile/src/shared/wasteDeclaration.ts
- mobile/src/shared/compliancePresentation.ts
- mobile/src/resident/WasteDeclarationPicker.tsx
- mobile/src/resident/ComplianceDeclaration.tsx
- mobile/src/resident/ComplianceHistory.tsx
- mobile/src/services/resident.ts
- mobile/src/offline/actions.ts
- mobile/src/app/collector/index.tsx
- mobile/src/shared/wasteDeclaration.test.mjs
- mobile/src/services/residentCompliance.test.mjs
- mobile/src/offline/actions.test.mjs
- mobile/tests/compliance-ui.mjs
- tests/official-pdf-export.test.mjs
- tests/official-pdf-browser.test.mjs
- PROJECT_CONTEXT.md
- ARCHITECTURE.md
- docs/PDF_EXPORT_AND_ITEM_COUNTS.md

Generated Android exports, build directories and controlled PDF test artifacts are under tmp/ and dist/ and are not application source. The temporary PDF fixture output contains test records only and is not published.
