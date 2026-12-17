# Operations reference

Read only the section needed for the task. Commands run from the repo root. These tools are separate from normal app development; many write Firebase immediately, send email, or replace generated files. Their current source is authoritative.

## Firebase admin setup and environment selection

Most TypeScript data scripts import `scripts/firebase-node.ts`. It:

1. Loads `.env.production` when `NODE_ENV=production`; otherwise `.env.local` (existing process variables take precedence).
2. Reads `VITE_FIREBASE_DATABASE_URL` for the database endpoint.
3. Reads a local service account at `./mbodatabase-firebase-adminsdk-fbsvc-7647ed8475.json` (Git-ignored; obtain separately).
4. Selects the RTDB path with `VITE_ENVIRONMENT`, defaulting to **alpha**.

These are independent choices. A `:prod` npm alias can select `.env.production` without setting the path to `prod`. Set the target explicitly, for example `npx cross-env VITE_ENVIRONMENT=prod npm run generate:DETs:prod`. Browser localStorage selection has no effect on these scripts. Migration-specific flags below can override path selection.

Do not commit service accounts or local env files. Never put Admin credentials in `VITE_*` variables. `setAdmin.ts` and the email script have their own loaders, described below.

## CSV import and DET generation

| Command | Inputs and effects |
| --- | --- |
| `npm run parse:alpha` | Loads `.env.local`; runs `scripts/import.ts`, then `generate:DETs:dev`. Writes Firebase using `VITE_ENVIRONMENT` (default alpha). |
| `npm run parse:prod` | Loads `.env.production`; same pipeline. **Does not set `VITE_ENVIRONMENT=prod`.** |
| `npm run parse` | Runs both aliases sequentially; may target the same branch unless their env settings differ. |
| `npm run generate:DETs` / `npm run generate:DETs:dev` | Runs `scripts/generateDETsMap.ts` with development env loading; updates Firebase DETs and their metadata timestamp. |
| `npm run generate:DETs:prod` | Same generator with production env loading; path still depends on `VITE_ENVIRONMENT`. |
| `npm run generate:DETs:json` | Local JSON mode; writes ignored root `DETsByDateMap.json` instead of updating Firebase. |
| `npm run generate:DETs:json:prod` | Local JSON mode, merging Firebase-only DET entries read from `prod`. Does not set `NODE_ENV=production`; endpoint still uses normal loader rules. |

`import.ts` reads `public/data/tblCaptures.csv`. It replaces year/program maps (preserving explicit program date ranges), writes event/band/index records per imported key without pruning old records, and updates metadata. It is a bulk import, not a validation command. The DET generator reads `tblDETDaily.csv`, `tblDETSpecies.csv`, `tblDETNetHours.csv`, and `tblSpecies.csv`; it fetches historical weather. Both need the Admin credentials above, **including local JSON mode**, because the Firebase module is imported at startup.

Pass generator options through npm:

```sh
npm run generate:DETs:json -- --source-dir /path/to/csvs --output /path/to/DETsByDateMap.json
```

`--merge-firebase-env alpha|prod` is accepted only with `--local-json`. Local JSON mode avoids RTDB writes but still uses network access for weather and optional Firebase reads. Review the artifact before any manual Firebase import.

## Other data tools

Unless noted, invoke TypeScript tools with `npx tsx scripts/<file>.ts`; they use the shared Admin setup. Inspect the implementation and target before running an operation.

| Tool or command | Behavior / arguments |
| --- | --- |
| `npm run copy:prod-to-alpha` | Copies selected prod maps to alpha, replaces small maps and removes orphaned large-map entries; overwrites alpha data without a prompt. |
| `npm run migrate:volunteers:alpha` / `npm run migrate:volunteers:prod` | Explicitly sets env file mode and target path. Rebuilds volunteers, **sets all observer classes to 3**, and deletes legacy volunteer name/class maps. No dry run. |
| `migrateBandGroupSizesMap.ts --env=alpha` | Reads Firebase and reports direct evidence/suggestions. `--verbose` adds detail; `--apply` writes direct evidence, `--apply-suggestions` selects heuristic suggestions instead. Use `--env=prod` to target prod. |
| `migrateProgramDateRanges.ts --environment alpha` | Reads Firebase and previews inferred date ranges from DETs, skipping programs with existing ranges; add `--apply` to write. Also accepts `--environment prod`. |
| `seedMapTimestamps.ts` | Writes per-map metadata timestamps to **both alpha and prod**. No target flag or dry run. |
| `importMagicTable.ts` | Exports `importMagicTable()`, which reads `public/data/magic_table.csv` and replaces shared `constants/magicTable/pyle`, outside alpha/prod branches. Has no direct-run invocation: executing the file alone does not upload. |
| `generateSpeciesMap.ts` | Local CSV generator: reads `public/data/tblSpecies.csv`, overwrites `src/types/species.ts`. Review generated changes and species helpers/overrides. |
| `generate-compact-dets.ts` | Reads Firebase DETs for `VITE_ENVIRONMENT`; replaces tracked `public/data/trends-data.json`. Does not write Firebase. |
| `setAdmin.ts` | Loads `.env.local` and the same service account file; grants `users/{uid}/role=admin` to **every Firebase Auth user** in the project. No user selector or dry run. |
| `extract-csv-from-accessdb.vba` | Access VBA export helper; run inside Microsoft Access. Its output directories are hardcoded in the source; adjust them, then place the five CSV exports in `public/data/`. |

Offline RTDB export migration:

```sh
node scripts/migrateRtdbExportLocations.mjs input.json output.json report.json
```

Reads `public/data/tblCaptures.csv` and the input export, rewrites location/program data, and writes an output export plus a report. It also **replaces the output's alpha branch with a copy of prod**. It does not contact Firebase; reviewing/importing that output is a separate operation. Keep exports out of Git and out of assistant context.

The root `restore_gt_zotero_fields.py` and `fix_only_three_gt_json.py` are one-off Word/Zotero repair utilities, unrelated to the app. Each takes `GT.docx COMPLETE.docx OUTPUT.docx` and requires Python `lxml`; read its hardcoded citation assumptions before reuse. The latter also reads a hardcoded local Downloads document.

## Daily email

`scripts/sendDailyBirdSummary.ts` reads Firebase and sends a real Gmail SMTP message for captures in the past 24 hours (skips sending when there are none). It does not use `firebase-node.ts`.

1. Copy `.env.email.example` to `.env.email.local` if the local file does not exist.
2. Fill `EMAIL_USER`, `EMAIL_PASSWORD` (Gmail app password), `RECIPIENT_EMAIL` (single address or comma-separated list), and `FIREBASE_SERVICE_ACCOUNT_PATH`.
3. Run `npm run email:daily-birds` when sending is intended. There is no dry-run flag.

Supported overrides: `EMAIL_ENV_FILE` (default `.env.email.local`), `FIREBASE_SERVICE_ACCOUNT` (inline JSON, takes precedence over the path), `FIREBASE_DATABASE_URL`, `FIREBASE_ENVIRONMENT` (default prod), and `TZ` (default America/Toronto). The script's reporting date calculations use America/Toronto.

`.github/workflows/daily-bird-summary.yml` declares cron `59 11 * * *` with `timezone: America/Toronto`, plus manual dispatch. It uses the Firebase service-account secret plus `EMAIL_USER`, `EMAIL_PASSWORD`, and `RECIPIENT_EMAIL` repository secrets.

## Icons

| Command | Requirements / output |
| --- | --- |
| `npm run generate:icons` | Reads `src/assets/wbg-icon.svg`; generates `public/icon-1024.png`, `icon-256.png`, and copies `icon-1024.svg`. Imports `sharp`, which is currently absent from `package.json`. |
| `npm run generate:ico` | Builds `public/icon.ico` from `public/icon-1024.png`. Also requires undeclared `sharp`. |
| `npm run generate:icns` | macOS `sips` and `iconutil`; builds `public/icon.icns` from the 1024px PNG. |

Icon generators are optional maintenance tools, not build prerequisites.

## Deployment

`npm run deploy` builds the PWA and runs `firebase deploy --only hosting,database`. It needs an authenticated Firebase CLI (not declared in `package.json`) and deploys **both hosting and database rules** to the selected Firebase project. `.firebaserc` defaults to `mbodatabase`; verify the CLI's project selection before deployment. Hosting serves `dist/`, rewrites routes to `index.html`, and applies cache headers in `firebase.json`. Database rules/indexes are in `database.rules.json`.

Pushing to `main` triggers `.github/workflows/firebase-hosting-merge.yml`: Node 22 (required by Firebase CLI 16), `npm install`, production env generation from secrets/config, build, then **live hosting only**. It does not deploy database rules, run lint, or run tests. Firebase secrets are `FIREBASE_SERVICE_ACCOUNT_MBODATABASE`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_APP_ID`, and `VITE_FIREBASE_MEASUREMENT_ID`; other web configuration is in the workflow. Local `npm run deploy` has a wider deployment scope than this workflow.

Service worker generation is configured in `vite.config.ts`; lifecycle/reload handling is in `src/main.tsx`. Only `data/det-calendar.json` is explicitly included as a data JSON precache entry; public trends data is fetched separately.
