# MBO Database

Bird banding records, recaptures, daily estimated totals (DETs), and reports for McGill Bird Observatory. A React 18 + TypeScript web app/PWA with Firebase Realtime Database and Auth, IndexedDB caching and pending captures, Zustand, HeroUI/Tailwind, and D3 charts.

- [AI/contributor guide and code map](AGENTS.md)
- [Imports, migrations, assets, email, and deployment](docs/OPERATIONS.md)

## Run locally

Use Node.js 20.19+ within the Node 20 line used by CI, or a compatible newer version (22.12+). Run commands from the repository root.

```sh
npm install
cp .env.example .env.local
# Fill .env.local with your Firebase project's web app configuration.
npm run dev
```

Open the URL printed by Vite (normally `http://localhost:5173`). If `.env.local` already exists, edit it instead of copying over it. Obtain the web configuration from the project's Firebase console or a maintainer; admin credentials are unnecessary for the browser app. Restart Vite after environment-file changes. `VITE_*` values are bundled into the client.

**The browser defaults to the `prod` database branch even in development.** Before editing data, select `alpha` in the admin **Developer Tools** dialog, or run this in the local app's browser console:

```js
localStorage.setItem("mbo_environment", "alpha");
location.reload();
```

`alpha` and `prod` are paths within the configured Firebase database. Switching paths does not change the Firebase project. The browser ignores `VITE_ENVIRONMENT`; that setting is for admin scripts.

Sign in with an existing Firebase Auth account. Admin controls depend on `users/{uid}/role`. `/#trends` is public; other pages require sign-in while online. Offline use needs a previously populated local cache. The project has no configured Firebase emulator or seeded demo mode; local development connects to the configured Firebase service.

## Check changes

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite development server |
| `npm run build` | Typecheck `src/` and `vite.config.ts`, build into `dist/`, generate PWA service worker |
| `npm run preview` | Serve the existing build locally (normally port 4173) |
| `npm run lint` | Repository ESLint check |
| `npx eslint src/path/to/file.tsx` | Lint only a changed file |

There is no automated test runner or `npm test`. Build does not typecheck `scripts/`. For UI changes, smoke-test the affected page and form; for queue/sync changes, also check save, reload, offline/reconnect, and environment isolation using alpha data. Do not clear IndexedDB with unsynced work.

`.npmrc` disables lockfile creation: use `npm install`, not `npm ci`. Dependency resolution is not pinned by a lockfile.

## How data moves

`DataProvider` handles auth and loads environment-specific Firebase/IndexedDB data, overlays queued captures, and rebuilds derived indexes. Small metadata/UI state lives in Zustand; the large bird-event collection stays in a separate mutable `Map`. UI mutations go through `actions`: captures enter a durable local queue before upload; DET saves require online sign-in, write directly to Firebase, then update the cache. See [AGENTS.md](AGENTS.md) for the task-to-file map and invariants.

`public/data/` contains import CSVs and runtime assets: `trends-data.json` powers public trends and `det-calendar.json` supplies DET calendar defaults. Import CSVs are not needed to build or run the app. Data imports do require their source CSVs, including `tblCaptures.csv`; obtain missing files from the maintainer's Access export.

## Common issues

- **Firebase startup/sign-in error:** check `.env.local`, the selected project, and its Auth configuration; restart Vite after changes. Production builds also load `.env.production`, whose mode-specific values override `.env.local`; use `.env.production.local` for local production-build overrides.
- **Offline with no data:** connect, sign in, and let the selected environment finish loading before testing offline.
- **Stale installed PWA:** close/reopen or reload online so the service worker can update. Registration/update handling lives in `src/main.tsx`; PWA precaching lives in `vite.config.ts`.
- **Lint fails:** compare with the existing baseline and report unrelated errors separately; do not mix cleanup into a focused change.

`OFFLINE_APP_PROPOSAL.md` and `WEATHER_TABLE_ANALYSIS.md` are historical design notes; verify current behavior in source. The current app is a browser/PWA; the leftover Electron tsconfig is not a desktop build workflow.
