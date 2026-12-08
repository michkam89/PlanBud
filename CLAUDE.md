# CLAUDE.md

## What this is
"PlanBud": a construction diary and schedule. UI and docs are in Polish. The whole app is `planbud_harmonogram_i_kontrola_budowy.html` (Tailwind from CDN, inline JS). No build tooling, package.json, linter or tests.

## Local preview
```bash
python3 -m http.server 8000   # open /planbud_harmonogram_i_kontrola_budowy.html
```

## Deployment
- **GitHub Pages** from the `gh-pages` branch: `pages.yml` copies the HTML to `_site/index.html` and publishes it to the branch root on push to `main`, keeping `pr-preview/`.
- **PR previews** (`pr-preview.yml`): every PR gets `pr-preview/pr-<n>/` and a sticky comment with the link; removed when the PR closes.
- Renaming the HTML file breaks both workflows; update them together.

## Never break user data
State lives in `localStorage` under `planbud_state_v1`. Renaming the key or changing the state shape without a migration silently drops users' data.

## Git workflow (GitHub Flow)
- `main` is the only permanent branch and must always be deployable.
- Every task or fix gets its own branch (`feature/*`, `fix/*`) and a PR to `main`. Never push to `main` directly. Do not merge without the owner's approval.
