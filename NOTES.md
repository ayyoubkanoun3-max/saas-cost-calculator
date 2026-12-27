# Project Notes — SaaS Cost Calculator

Internal handoff notes. This file is **not** deployed to Cloudflare Pages (excluded from `dist/`).

## Current State
- **Repository:** `ayyoubkanoun3-max/saas-cost-calculator`
- **Branch:** `main`
- **Base Commit (prior to CI deploy/notes update):** `517e598` — *Add CI validation, .gitignore, SEO tags, and app.js guards*
- **Live URL:** `https://saas-cost-calculator.pages.dev`
- **Cloudflare Pages Project:** `saas-cost-calculator` (Direct Upload)

## Architecture
- Pure static site with **no frameworks and no build step**.
- Served root files:
  - `index.html` — page structure, SEO tags, inline SVG favicon
  - `style.css` — styling and responsive layout
  - `app.js` — interactive calculator logic and guards
  - `data.json` — pricing and tool dataset (`6` categories, `24` tools, `3` presets, `12` comparison pairs)

## CI & Deployment
- Workflow: `.github/workflows/validate.yml` (`Validate Static Site`)
- **`validate` job:** Checks required files, blocks tracked `.env` files, runs `node --check app.js`, and validates `data.json` schema/pricing/cross-references.
  - `STRICT_AFFILIATE_URLS: "false"` — placeholder `example.com` URLs currently emit warnings instead of failing CI. Flip to `"true"` once all affiliate URLs are replaced.
- **`deploy` job:** Runs after `validate` (`needs: validate`) only on `main` (`push`, or `workflow_dispatch` triggered on `main`; skipped on `pull_request` and other branches), with `concurrency` group `pages-deploy` (`cancel-in-progress: false`).
  - Stages only public static files into a clean `dist/` directory: `index.html`, `style.css`, `app.js`, `data.json`, plus `sitemap.xml`, `robots.txt`, and `compare/` conditionally if they exist.
  - Excludes `.github/`, `.gitignore`, `NOTES.md`, and any scripts.
  - Deploys `dist/` via `npx --yes wrangler pages deploy` to project `saas-cost-calculator` on branch `main`.
  - Requires GitHub repository secrets:
    - `CLOUDFLARE_API_TOKEN`
    - `CLOUDFLARE_ACCOUNT_ID`
  - Includes a pre-deploy check that fails cleanly with an error message if either secret is missing (never store tokens in the repo or paste them into chat).

## Data Status
- **Affiliate URLs:** All `24` `affiliateUrl` entries in `data.json` are currently `https://example.com/partner/...` placeholders.
- **Pricing:** All prices are sample estimates pending verification against current vendor tiers and seat minimums.

## Next Milestones
1. Verify and update real vendor pricing, billing models, and seat minimums in `data.json`.
2. Replace all `24` `https://example.com/partner/...` placeholders with real affiliate/partner URLs, then set `STRICT_AFFILIATE_URLS: "true"` in `.github/workflows/validate.yml`.
3. Add programmatic comparison pages under `compare/` for the 12 tool-vs-alternative pairs.
4. Add `sitemap.xml` and `robots.txt` at the repo root (already supported conditionally by the `dist/` staging step).
5. Confirm `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are set in GitHub Secrets and verify automated deploys on push to `main`.
