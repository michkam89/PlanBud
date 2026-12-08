# CLAUDE.md

## What this is
"PlanBud": a construction diary and schedule. UI and docs are in Polish. The whole app is `app/index.html` (vendored Tailwind and Inter in `app/vendor/`, works offline; inline JS). No build tooling, package.json, linter or tests.

## Local preview
```bash
python3 -m http.server 8000 -d app   # open http://localhost:8000/
```

## Deployment
- **GitHub Pages** from the `gh-pages` branch: `pages.yml` copies `app/` to `_site/` and publishes it to the branch root on push to `main`, keeping `pr-preview/`.
- **PR previews** (`pr-preview.yml`): every PR gets `pr-preview/pr-<n>/` and a sticky comment with the link; removed when the PR closes.
- Moving `app/` breaks both workflows; update them together.

## Never break user data
State lives in `localStorage` under `planbud_state_v1`. Renaming the key or changing the state shape without a migration silently drops users' data.

## Git workflow (GitHub Flow)
- `main` is the only permanent branch and must always be deployable.
- Every task or fix gets its own branch (`feature/*`, `fix/*`) and a PR to `main`. Never push to `main` directly. Do not merge without the owner's approval.
