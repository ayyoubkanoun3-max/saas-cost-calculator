# Project Notes — SaaS Cost Calculator

Internal handoff notes. This file is **not** deployed to Cloudflare Pages (excluded from `dist/`).

## Current State
- **Repository:** `ayyoubkanoun3-max/saas-cost-calculator`
- **Branch:** `main`
- **Last Deployed Commit:** `2983093` — *fix: add officialUrl fallback and strict https link gating* (GitHub Actions run `52632394139`, `validate` + `deploy` passed)
- **Live URL:** `https://saas-cost-calculator.pages.dev`
- **Cloudflare Pages Project:** `saas-cost-calculator` (Direct Upload via GitHub Actions)

## Architecture
- Pure static site with **no frameworks, no npm build, and zero Python third-party dependencies**.
- Source root files:
  - `index.html` — calculator page structure, SEO tags, inline SVG favicon (untouched in Git; build-time links injected into `dist/index.html`)
  - `style.css` — styling and responsive layout
  - `app.js` — interactive calculator logic, `maxMonthlyFee` cap support, strict `https://` URL sanitization, and `affiliateUrl` → `officialUrl` link resolution
  - `data.json` — verified pricing and tool dataset (`6` categories, `24` tools, `3` presets, `12` comparison pairs; verified `December 29, 2026`)
  - `404.html` — lightweight error page matching `style.css` so Cloudflare Pages returns real `HTTP 404`
  - `build_seo.py` — pure Python 3 stdlib generator that builds into `dist/`:
    - `compare/<current-id>-vs-<alternative-id>/index.html` (12 trailing-slash comparison pages)
    - `compare/index.html` (directory page grouped by category)
    - `sitemap.xml` (only indexable pages; `<lastmod>` derived from `meta.lastUpdated`)
    - `robots.txt` (`Allow: /` + sitemap URL)
    - Injects a compact "Compare SaaS Tool Pairs" links section into `dist/index.html` before `<footer>`

## Link Resolution & Indexability Guard
- Link resolution priority (both `app.js` and `build_seo.py`):
  1. Valid live `https://` `affiliateUrl` (not `example.com`, `*.example.com`, or trailing-dot `example.com.`) → `target="_blank" rel="sponsored noopener noreferrer"`
  2. Otherwise, valid live `https://` `officialUrl` → `target="_blank" rel="noopener noreferrer"` (no `sponsored`)
  3. Otherwise, no outbound anchor (`Link unavailable` in comparison pages, omitted in calculator)
- Per-pair indexability guard checks **both** `tool` and `alt`. Once all 24 tools have live `officialUrl` values, all 12 comparison pages and `/compare/` become `index, follow` and enter `sitemap.xml` (14 URLs total).
- `STRICT_AFFILIATE_URLS: "false"` remains enabled in `.github/workflows/validate.yml` until placeholder `affiliateUrl` entries are replaced with approved partner links.
- `.github/workflows/validate.yml` validates optional `officialUrl` (must be live `https://`, non-`example.com`) and optional `maxMonthlyFee` (positive finite number).

## Upcoming Scheduled Reminders
- **February 1, 2027 — Trello Standard price increase:** Atlassian announced Trello Standard increases from `$6.00` monthly / `$5.00` annual to **`$7.50` monthly / `$6.00` annual** effective on renewals on or after February 1, 2027. Update `trello-standard` in `data.json` and bump `meta.lastUpdated` on that date.

## Next Milestones
1. Apply for affiliate programs and replace `https://example.com/partner/...` placeholders in `data.json` as approvals come through (then flip `STRICT_AFFILIATE_URLS: "true"` once all 24 are replaced).
2. Submit `https://saas-cost-calculator.pages.dev/sitemap.xml` in Google Search Console and verify indexing of `/`, `/compare/`, and the 12 comparison pairs.
3. Periodically re-verify vendor pricing (especially Mixpanel event tiers, HubSpot promo status, 1Password/Bitwarden monthly billing availability, and Trello on Feb 1, 2027).
