# Working on MBO DB

React/TypeScript PWA for McGill Bird Observatory banding records and daily estimated totals (DETs). Firebase Realtime Database + Auth, IndexedDB offline queue, Zustand, HeroUI, Tailwind, Vite.

## Work efficiently

- Prefer the simplest solution and minimal changes. Ask when missing requirements affect behavior; do not invent scope.
- Read this file first. Open [README.md](README.md) for setup/troubleshooting or [docs/OPERATIONS.md](docs/OPERATIONS.md) for scripts/deployment only when needed.
- Start with the relevant paths below; use scoped `rg -n` searches and bounded reads. Avoid scanning the whole repo.
- Skip `node_modules/`, `dist/`, `.firebase/`, `accessdb/`, archives, `public/data/`, and `reports/` unless the task needs them. Never dump datasets or credentials into context. Sample data headers/rows only when necessary.
- Match nearby TypeScript/React code; use existing helpers and components before adding abstractions or dependencies. Maintain these docs when commands or architecture change.

## Commands

`npm install` (no lockfile by design); `npm run dev`; `npm run build` (app + Vite typecheck, then PWA bundle); `npm run lint`. For focused lint: `npx eslint path/to/changed.tsx`.

No test runner is configured. For code changes, build and lint relevant files; report existing failures separately. For docs-only changes, check links/commands and `git diff --check`. Build excludes `scripts/`. Imports, migrations, deploys, and email have external effects; run them only when the task calls for them.

## Find the code

| Task | Start here |
| --- | --- |
| Startup, hash routes, auth, page registration | `src/main.tsx`, `src/App.tsx`, `src/components/Navigation.tsx`, `src/components/PageContent/PageContent.tsx` |
| Capture forms, validation, listings | `src/components/Modals/AddBirdEventModal.tsx`, `src/types/birdEventErrors.ts`, `src/components/PageContent/Programs/Captures/` |
| Mutations, queue upload | `src/stores/actions.ts` |
| Load/auth/reconnect, incremental sync | `src/services/{DataService.tsx,birdEventSync.ts,birdEventDelta.ts}`, `src/stores/syncPlan.ts` |
| Event collection, UI state, persistence | `src/services/birdEventsStore.ts`, `src/stores/useAppStore.ts`, `src/services/indexedDB.ts` |
| Derived indexes, counts, band allocation | `src/stores/{derive,rebuildAppState}.ts` |
| Schemas, species, DET identity/forms | `src/types/`, `src/utils/detIdentity.ts`, `src/components/Modals/DET/` |
| Reports, public trends, weather | `src/components/PageContent/{Reports/,Trends.tsx}`, `src/services/weatherService.ts` |
| Shared modal UI, styling | `src/components/Modals/{ModalShell.tsx,modalDefaults.ts,modalInteractions.ts}`, `src/index.css`, `tailwind.config.js` |

## Preserve these invariants

- Browser environment defaults to **prod** (`src/firebase.ts`); use `alpha` for development. Browser selection is localStorage `mbo_environment`; `VITE_ENVIRONMENT` selects admin-script paths only.
- Keep the large event collection in `birdEventsStore`'s mutable `Map`, outside React/Zustand. Use store methods and `useBirdEventsVersion()` for live reads; avoid full collection copies per save and use narrow Zustand selectors.
- Use `actions` for mutations. Persist pending captures before showing success; remove queued rows only after Firebase accepts the atomic write. DET saves require online sign-in and write directly to Firebase. Keep cache, queue, and database operations environment-scoped. Sync cursors use server `syncedAt` and advance after local persistence/rebuild.
- Preserve capture history (`previousEventId`/`modifiedEventId`) and band reset generations; reuse `isActiveBirdEvent`. Rebuilding indexes must retain empty programs and their stored date ranges.
- DET identity is date **and program**, using `getDETProgramKey`/`findDETEntry`. Band `-00` belongs to the previous group: use `getBandGroupMapKey` and preserve leading zeros.
- Persisted species keys differ from display aliases: reuse `resolveSpeciesKey`/`getSpeciesDisplayCode` in `src/types/species.ts`.
