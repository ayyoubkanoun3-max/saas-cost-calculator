# Project Notes — SaaS Cost Calculator

Internal handoff notes. This file is **not** deployed to Cloudflare Pages (excluded from `dist/`).

## Current State
- **Repository:** `ayyoubkanoun3-max/saas-cost-calculator`
- **Branch:** `main`
- **Base Deployed Commit:** `83bc4b8` — *Add automated Cloudflare Pages deploy job and NOTES.md* (GitHub Actions run `52086622629`, both `validate` and `deploy` passed)
- **Live URL:** `https://saas-cost-calculator.pages.dev`
- **Cloudflare Pages Project:** `saas-cost-calculator` (Direct Upload via GitHub Actions)

## Architecture
- Pure static site with **no frameworks, no npm build, and zero Python third-party dependencies**.
- Source root files:
  - `index.html` — calculator page structure, SEO tags, inline SVG favicon (untouched in Git; build-time links injected into `dist/index.html`)
  - `style.css` — styling and responsive layout
  - `app.js` — interactive calculator logic and guards
  - `data.json` — pricing and tool dataset (`6` categories, `24` tools, `3` presets, `12` comparison pairs)
  - `404.html` — lightweight error page matching `style.css` so Cloudflare Pages returns real `HTTP 404` instead of SPA fallback `200` (fixes soft-404s)
  - `build_seo.py` — pure Python 3 stdlib generator that builds into `dist/`:
    - `compare/<current-id>-vs-<alternative-id>/index.html` (12 trailing-slash comparison pages)
    - `compare/index.html` (directory page grouped by category)
    - `sitemap.xml` (includes `/` plus only indexable pages without placeholder `noindex`)
    - `robots.txt` (`Allow: /` + sitemap URL)
    - Injects a compact "Compare SaaS Tool Pairs" links section into `dist/index.html` before `<footer>`

## Placeholder-URL Safety Guard
- `STRICT_AFFILIATE_URLS: "false"` remains enabled in `.github/workflows/validate.yml` (`validate` job).
- All `24` `affiliateUrl` entries in `data.json` are currently `https://example.com/partner/...` placeholders with sample pricing.
- `build_seo.py` automatically emits `<meta name="robots" content="noindex, nofollow">` on any comparison page where either tool still uses `example.com` (and on `/compare/` while zero pairs are indexable), and excludes `noindex` pages from `sitemap.xml`. Once real URLs replace `example.com`, pages become indexable and enter `sitemap.xml` automatically without code changes.

## CI & Deployment
- Workflow: `.github/workflows/validate.yml` (`Validate Static Site`)
- **`validate` job:** Checks required files (including `404.html` and `build_seo.py`), blocks tracked `.env` files, runs `node --check app.js`, validates `data.json`, runs `python3 build_seo.py --data data.json --out "$RUNNER_TEMP/seo-check"`, strictly parses `sitemap.xml` with Python XML parser, and verifies `404.html`, `robots.txt`, `compare/index.html`, and all `12` comparison pages exist.
- **`deploy` job:** Runs after `validate` (`needs: validate`) only on `main` (`push`, or `workflow_dispatch` on `main`), with `concurrency` group `pages-deploy` (`cancel-in-progress: false`).
  - Stages `index.html`, `style.css`, `app.js`, `data.json`, and `404.html` into a clean `dist/` directory.
  - Runs `python3 build_seo.py --data data.json --out dist`.
  - Excludes `.github/`, `.gitignore`, `NOTES.md`, and `build_seo.py` from `dist/`.
  - Deploys `dist/` via `npx --yes wrangler pages deploy` using GitHub Secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
- `dist/` is listed in `.gitignore` so generated HTML clutter is never committed to Git.

## Next Milestones
1. Verify and update real vendor pricing, billing models, and seat minimums in `data.json`.
2. Replace all `24` `https://example.com/partner/...` placeholders with real affiliate/partner URLs, then set `STRICT_AFFILIATE_URLS: "true"` in `.github/workflows/validate.yml`.
3. Confirm in Search Console / live HTTP checks that nonexistent paths return `HTTP 404` and that once real URLs land, `sitemap.xml` expands from `/` to `/`, `/compare/`, and all `12` comparison pages.
