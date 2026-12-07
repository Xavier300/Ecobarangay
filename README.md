# EcoBarangay

A local community sustainability platform built with TanStack Start, React, and TypeScript.

## Development

Requirements:
- Node.js
- npm

```sh
npm install
npm run dev
```

## Built with

- TanStack Start
- TypeScript
- React
- Vite
- Tailwind CSS

## Web checks

The website contains Admin and Barangay Official portals. Resident and Collector operational screens use the Expo application under `mobile/`.

```sh
npx tsc --noEmit
npm run test:web
npm run build
```

For browser checks, run `npm run dev -- --host 127.0.0.1 --port 5175` in a separate terminal, then `npm run test:web:browser`. Tests use Chrome; set `CHROME_PATH` if needed and `WEB_TEST_BASE_URL` to use a different development URL. Supabase database checks remain `npm run test:waste:db` and `npm run test:compliance:db`.

## Cloudflare publication

Web app: https://ecobarangay-web.pages.dev

```sh
npx wrangler login
npm run deploy
```

Deployment builds the root web project, then `scripts/build-pages.mjs` prepares `dist/pages` with public assets and the existing SSR server as a Pages advanced-mode Worker. The adapter preserves `.html` URLs for portal guards and authentication callbacks. The generated Pages configuration lives outside the public upload at `dist/wrangler.jsonc`. The Expo app, local environment files, camera runtime data and manuscript audit artifacts are outside the upload. Supabase production callbacks use `https://ecobarangay-web.pages.dev/signin.html`; mobile callbacks remain listed in `supabase/config.toml`. The CCTV bridge continues to run separately. The previous standalone Worker is retained with its public Workers routes disabled; `npm run deploy:worker` is a separate backup deployment command.

## Working from a fresh clone

The web project is at the repository root and the Expo app is in `mobile/`. Copy approved local environment settings from your project administrator before connecting to shared services. Android builds that use Firebase require the team-provided `mobile/google-services.json`. The CCTV bridge and model setup are described in [CCTV AI setup](docs/CCTV_AI_SETUP.md). Keep local service configuration and camera evidence outside Git.
