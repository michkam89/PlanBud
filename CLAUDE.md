# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is
"PlanBud": a construction diary and schedule, used on a phone at the site and on a desktop. UI and docs are in Polish. No build tooling, package.json or linter. The whole app is `app/index.html` (inline JS; Tailwind 3.4.17 Play script and Inter woff2 vendored in `app/vendor/`, so it works offline), plus PWA files: `app/manifest.json`, `app/sw.js` (network-first with cache fallback, cache `planbud-v1`) and icons. The only tests cover the pure functions in the `// <merge-core>` and `// <schedule-core>` blocks of `app/index.html` (`tests/merge.test.mjs`, `tests/schedule.test.mjs`); each test extracts its block by these markers: `TZ=Europe/Warsaw node --test tests/*.test.mjs` (Node 22+, no dependencies). The check `tests` (`.github/workflows/tests.yml`) runs on every PR and on push to `main`.

## Local preview
```bash
python3 -m http.server 8000 -d app   # open http://localhost:8000/
```

## Architecture: one source, three outputs
On every push to `main`, `app/` is turned into:
1. **APK** (`.github/workflows/build-apk.yml`). CI generates the Capacitor 9 project from scratch (app id `pl.planbud.app`); `android/` and `package.json` are never committed. CI computes the version as the highest existing release tag `v<SERIES>.<n>` plus 1 (`SERIES: '0.1'`, `.0` if none), puts it into the app (`APP_VERSION`), the APK and the release tag, and publishes a GitHub Release with `PlanBud.apk`. Stable download URL: `releases/latest/download/PlanBud.apk`. To start a new series, edit `SERIES:` in the workflow. Only pushes to `main` touching `app/**` build an APK. Tests run first; red tests mean no release. `workflow_dispatch` works only once the workflow is on `main`; a manual run from another branch builds the artifact `PlanBud-test` (no release or tag).
2. **GitHub Pages**, served from the `gh-pages` branch. `pages.yml` copies `app/` to `_site/` and publishes it to the branch root on push to `main`, keeping `pr-preview/`.
   - **PR previews** (`pr-preview.yml`): every PR gets `pr-preview/pr-<n>/` and a sticky comment with the link; removed when the PR closes. The workflow seds the storage key to `planbud_preview_v1`, so previews never touch real data.
3. **PWA**: installable from Pages; `sw.js` serves the cached app offline.

Moving `app/` breaks the workflows; update them together.

## Load-bearing strings: CI seds them and fails via `grep -q` if they change
- `const APP_VERSION = 'dev';` in `app/index.html`
- `const STORAGE_KEY = 'planbud_state_v1';` in `app/index.html`

## Never break user data
- State lives in `localStorage` under `planbud_state_v1`. Renaming the key or changing the state shape without a migration silently drops users' data.
- Shape: `projectName`, `milestones`, `tasks` (with `subtasks`, `blockers`, `dependencies`), and top-level `deleted: {id: ms}` tombstones. Milestones, tasks, subtasks and blockers carry `updatedAt` (ms). `saveState` stamps changes by diffing against `lastSaved`, and deletions become tombstones. Never reuse ids.
- Import merges (`mergeStates`, in `merge-core`) by id and `updatedAt`, respecting tombstones. Never replace state wholesale.
- Updates install over the old APK only if the signature and app id match. Do not change the app id `pl.planbud.app` or the signing setup. The secret `ANDROID_DEBUG_KEYSTORE` (base64 PKCS12, alias `androiddebugkey`, password `android`; the owner keeps a backup outside the repo) is installed as the Gradle debug keystore. If the key changes, users must uninstall, and uninstalling erases their phone data.

## Data between devices
Manual: menu Kopia, Eksport JSON (Share sheet on Android, download in a browser) and Import JSON (merges into local data). Cloud sync is tracked in issue #1.

## Git workflow (GitHub Flow)
- `main` is the only permanent branch and must always be deployable.
- Every task or fix gets its own branch (`feature/*`, `fix/*`) and a PR to `main`. Never push to `main` directly. Do not merge without the owner's approval.
- Every merge that touches `app/` publishes the next `v<SERIES>.<n>` APK release, so land each milestone as a single squash-merged PR.
