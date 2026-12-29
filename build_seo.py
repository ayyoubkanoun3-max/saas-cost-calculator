#!/usr/bin/env python3
"""Generate programmatic SEO comparison pages, sitemap.xml, robots.txt, and
inject build-time comparison links into <out>/index.html.

Pure Python 3 standard library — no external dependencies.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse

SITE_ORIGIN = "https://saas-cost-calculator.pages.dev"
TEAM_SIZES = (1, 5, 10, 25, 50)
BENCHMARK_SEATS = 10

FAVICON_DATA_URI = (
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none'%3E"
    "%3Crect x='2' y='2' width='20' height='20' rx='6' fill='%23ecf8f6' stroke='%230f766e' stroke-width='1.5'/%3E"
    "%3Cpath d='M7.5 15.5V11.5M12 15.5V8.5M16.5 15.5V10.5' stroke='%230f766e' stroke-width='2' stroke-linecap='round'/%3E"
    "%3C/svg%3E"
)

BRAND_SVG = (
    '<svg class="brand-mark" width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">'
    '<rect x="2" y="2" width="20" height="20" rx="6" fill="currentColor" opacity="0.1"/>'
    '<path d="M7.5 15.5V11.5M12 15.5V8.5M16.5 15.5V10.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
    "</svg>"
)

INJECT_STYLE_START = "<!-- seo-compare-styles:start -->"
INJECT_STYLE_END = "<!-- seo-compare-styles:end -->"
INJECT_LINKS_START = "<!-- seo-compare-links:start -->"
INJECT_LINKS_END = "<!-- seo-compare-links:end -->"

COMPARE_PAGE_CSS = """
    body { padding-bottom: 0; }
    .breadcrumbs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 0.8125rem; color: var(--text-muted); margin-bottom: 14px; }
    .breadcrumbs a { color: var(--text-secondary); text-decoration: none; }
    .breadcrumbs a:hover { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; }
    .breadcrumbs span[aria-hidden="true"] { color: var(--border-strong); }
    .seo-hero-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; margin-bottom: 24px; }
    @media (min-width: 768px) { .seo-hero-grid { grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.9fr); gap: 20px; } }
    .seo-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 20px; box-shadow: var(--shadow-xs); min-width: 0; }
    .seo-card-accent { background: var(--accent-soft); border-color: var(--accent-border); }
    .seo-eyebrow { margin: 0 0 6px; font-size: 0.78rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--accent); }
    .seo-hero-value { margin: 0; font-size: clamp(1.75rem, 4vw, 2.3rem); font-weight: 700; letter-spacing: -0.03em; line-height: 1.1; color: var(--text); font-variant-numeric: tabular-nums; }
    .seo-hero-note { margin: 8px 0 0; font-size: 0.9rem; color: var(--text-secondary); line-height: 1.5; }
    .seo-reason { margin: 12px 0 0; font-size: 0.95rem; color: var(--text); line-height: 1.55; }
    .seo-meta-row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
    .seo-section { margin-bottom: 24px; }
    .seo-section h2 { margin: 0 0 6px; font-size: 1.2rem; font-weight: 650; letter-spacing: -0.015em; color: var(--text); }
    .seo-section-copy { margin: 0 0 14px; font-size: 0.875rem; color: var(--text-secondary); }
    .table-scroll { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface); box-shadow: var(--shadow-xs); }
    .compare-table { width: 100%; border-collapse: collapse; min-width: 560px; font-size: 0.875rem; font-variant-numeric: tabular-nums; }
    .compare-table th, .compare-table td { padding: 12px 14px; text-align: right; border-bottom: 1px solid var(--border); vertical-align: top; }
    .compare-table th:first-child, .compare-table td:first-child { text-align: left; }
    .compare-table thead th { font-size: 0.78rem; font-weight: 650; color: var(--text-secondary); background: var(--surface-subtle); white-space: nowrap; }
    .compare-table tbody tr:last-child td { border-bottom: 0; }
    .compare-table tbody tr.is-highlight { background: var(--accent-soft); }
    .cell-sub { display: block; font-size: 0.75rem; font-weight: 400; color: var(--text-muted); margin-top: 2px; }
    .savings-pos { color: var(--accent); font-weight: 700; }
    .savings-neg { color: var(--warn); font-weight: 600; }
    .seo-pair-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; }
    @media (min-width: 768px) { .seo-pair-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .seo-tool-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
    .seo-tool-title { margin: 0; font-size: 1.05rem; font-weight: 650; color: var(--text); }
    .seo-tool-badge { display: inline-flex; align-items: center; font-size: 0.72rem; font-weight: 600; padding: 3px 8px; border-radius: var(--radius-pill); background: var(--surface-subtle); border: 1px solid var(--border); color: var(--text-secondary); }
    .seo-tool-badge.is-value { background: var(--accent-soft); border-color: var(--accent-border); color: var(--accent); }
    .seo-price-line { margin: 0 0 10px; font-size: 0.9rem; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
    .seo-price-line strong { color: var(--text); font-size: 1.05rem; }
    .seo-features { margin: 12px 0 16px; padding-left: 18px; color: var(--text-secondary); font-size: 0.875rem; line-height: 1.55; }
    .seo-features li + li { margin-top: 4px; }
    .seo-card-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .seo-card-actions .btn { white-space: normal; text-align: center; }
    .seo-placeholder-note { margin: 12px 0 0; font-size: 0.8rem; color: var(--warn); background: var(--warn-soft); border: 1px solid var(--warn-border); border-radius: var(--radius-sm); padding: 8px 12px; }
    .seo-related-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
    @media (min-width: 640px) { .seo-related-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (min-width: 1024px) { .seo-related-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    .seo-link-card { display: flex; flex-direction: column; gap: 4px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md); padding: 14px 16px; text-decoration: none; color: inherit; box-shadow: var(--shadow-xs); transition: border-color 140ms ease, box-shadow 140ms ease; min-width: 0; overflow-wrap: anywhere; }
    .seo-link-card:hover { border-color: var(--accent); box-shadow: var(--shadow-sm); }
    .seo-link-card-title { font-size: 0.92rem; font-weight: 600; color: var(--text); }
    .seo-link-card-meta { font-size: 0.78rem; color: var(--accent); font-weight: 500; font-variant-numeric: tabular-nums; }
    .seo-link-card-sub { font-size: 0.76rem; color: var(--text-muted); }
    .seo-back-row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 8px; }
    .seo-note-box { margin-top: 12px; font-size: 0.8rem; color: var(--text-muted); line-height: 1.5; }
    .seo-cat-group { margin-bottom: 28px; }
    .seo-cat-group:last-child { margin-bottom: 0; }
"""

HOME_LINKS_CSS = """
  <style>
    .seo-links-section { padding-top: 8px; padding-bottom: 40px; }
    .seo-links-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-lg); padding: 20px; box-shadow: var(--shadow-xs); }
    .seo-links-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px 16px; margin-bottom: 14px; }
    .seo-links-head h2 { margin: 0; font-size: 1.1rem; font-weight: 650; letter-spacing: -0.015em; color: var(--text); }
    .seo-links-head a { font-size: 0.85rem; font-weight: 600; color: var(--accent); text-decoration: none; }
    .seo-links-head a:hover { text-decoration: underline; text-underline-offset: 2px; }
    .seo-links-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px 16px; list-style: none; margin: 0; padding: 0; }
    @media (min-width: 640px) { .seo-links-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (min-width: 1024px) { .seo-links-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    .seo-links-grid a { display: inline-flex; font-size: 0.85rem; color: var(--text-secondary); text-decoration: none; padding: 3px 0; overflow-wrap: anywhere; }
    .seo-links-grid a:hover { color: var(--accent); text-decoration: underline; text-underline-offset: 2px; }
  </style>
"""


def esc(value: object) -> str:
    return html.escape("" if value is None else str(value), quote=True)


def sanitize_url(raw_url: object) -> str | None:
    if not isinstance(raw_url, str) or not raw_url.strip():
        return None
    parsed = urlparse(raw_url.strip())
    if parsed.scheme in ("https", "http") and parsed.netloc:
        return parsed.geturl()
    return None


def is_placeholder_url(raw_url: object) -> bool:
    if not isinstance(raw_url, str) or not raw_url.strip():
        return True
    parsed = urlparse(raw_url.strip())
    if parsed.scheme.lower() != "https" or not parsed.hostname:
        return True
    host = parsed.hostname.lower().rstrip(".")
    return not host or host == "example.com" or host.endswith(".example.com")


def resolve_tool_link(tool: dict) -> dict | None:
    """Resolve outbound link priority: valid affiliateUrl -> valid officialUrl.

    Only live https:// URLs (non-example.com) are accepted.
    """
    affiliate_raw = tool.get("affiliateUrl")
    if not is_placeholder_url(affiliate_raw):
        return {
            "url": urlparse(affiliate_raw.strip()).geturl(),
            "rel": "sponsored noopener noreferrer",
            "kind": "affiliate",
        }

    official_raw = tool.get("officialUrl")
    if not is_placeholder_url(official_raw):
        return {
            "url": urlparse(official_raw.strip()).geturl(),
            "rel": "noopener noreferrer",
            "kind": "official",
        }

    return None


def is_tool_ready(tool: dict) -> bool:
    return resolve_tool_link(tool) is not None


def calculate_tool_monthly_cost(tool: dict, billing_mode: str, seat_count: int) -> float:
    """Exact pricing math matching app.js calculateToolMonthlyCost()."""
    safe_seats = max(0, seat_count)
    btype = tool.get("billingType", "per_seat")
    if btype not in ("per_seat", "flat", "tiered_base"):
        btype = "per_seat"

    if safe_seats == 0 and btype != "flat":
        return 0.0

    monthly_price = max(0.0, float(tool.get("monthlyPrice", 0) or 0))
    annual_monthly_price = max(0.0, float(tool.get("annualMonthlyPrice", monthly_price) or 0))
    annual_monthly_price = min(annual_monthly_price, monthly_price) if monthly_price > 0 else 0.0

    if btype == "flat":
        cost = annual_monthly_price if billing_mode == "annual" else monthly_price
    elif btype == "tiered_base":
        base_monthly = max(0.0, float(tool.get("baseMonthlyFee", 0) or 0))
        base_annual = max(0.0, float(tool.get("baseAnnualMonthlyFee", 0) or 0))
        base_annual = min(base_annual, base_monthly) if base_monthly > 0 else 0.0
        included_seats = max(0, round(float(tool.get("includedSeats", 0) or 0)))

        base = base_annual if billing_mode == "annual" else base_monthly
        unit = annual_monthly_price if billing_mode == "annual" else monthly_price
        extra_seats = max(0, safe_seats - included_seats)
        cost = base + extra_seats * unit
    else:
        # per_seat
        unit = annual_monthly_price if billing_mode == "annual" else monthly_price
        cost = safe_seats * unit

    cap = tool.get("maxMonthlyFee")
    if isinstance(cap, (int, float)) and not isinstance(cap, bool) and cap > 0:
        cost = min(cost, float(cap))
    return cost


def format_money(amount: float, currency_symbol: str = "$", *, exact: bool = False) -> str:
    sign = "-" if amount < 0 else ""
    safe = abs(float(amount))
    if exact or (0 < safe < 20 and abs(safe - round(safe)) > 1e-9):
        return f"{sign}{currency_symbol}{safe:,.2f}"
    return f"{sign}{currency_symbol}{round(safe):,}"


def format_price_short(amount: float, currency_symbol: str = "$") -> str:
    safe = max(0.0, float(amount))
    if abs(safe - round(safe)) < 1e-9:
        return f"{currency_symbol}{int(round(safe)):,}"
    return f"{currency_symbol}{safe:,.2f}"


def format_percent(ratio: float) -> str:
    if ratio <= 0:
        return "0%"
    return f"{round(ratio * 100)}%"


def parse_lastmod(raw_value: object) -> str | None:
    if not isinstance(raw_value, str) or not raw_value.strip():
        return None
    text = raw_value.strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        return text
    for fmt in ("%B %Y", "%b %Y", "%B %d, %Y", "%b %d, %Y"):
        try:
            dt = datetime.strptime(text, fmt)
            return dt.strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def billing_model_label(tool: dict, sym: str = "$") -> str:
    btype = tool.get("billingType")
    if btype == "flat":
        return "Flat team price"
    if btype == "tiered_base":
        seats = int(tool.get("includedSeats", 0) or 0)
        return f"Base fee includes {seats} seats"
    cap = tool.get("maxMonthlyFee")
    if isinstance(cap, (int, float)) and not isinstance(cap, bool) and cap > 0:
        return f"Per seat (cap {format_price_short(float(cap), sym)}/mo)"
    return "Per seat"


def price_summary_html(tool: dict, sym: str) -> str:
    btype = tool.get("billingType")
    monthly_num = float(tool["monthlyPrice"])
    annual_num = float(tool["annualMonthlyPrice"])
    m_price = format_price_short(monthly_num, sym)
    a_price = format_price_short(annual_num, sym)
    same_rate = abs(monthly_num - annual_num) < 1e-9
    cap = tool.get("maxMonthlyFee")
    has_cap = isinstance(cap, (int, float)) and not isinstance(cap, bool) and cap > 0

    if btype == "flat":
        if same_rate:
            return f"<strong>{esc(a_price)}</strong> / mo flat"
        return f"<strong>{esc(a_price)}</strong> / mo billed annually ({esc(m_price)} / mo billed monthly)"
    if btype == "tiered_base":
        seats = int(tool.get("includedSeats", 0) or 0)
        b_m = format_price_short(float(tool["baseMonthlyFee"]), sym)
        b_a = format_price_short(float(tool["baseAnnualMonthlyFee"]), sym)
        return (
            f"<strong>{esc(b_a)}/mo base</strong> (includes {seats} seats) + {esc(a_price)}/extra seat annually "
            f"({esc(b_m)} base + {esc(m_price)}/extra seat monthly)"
        )
    if same_rate:
        if has_cap:
            return f"<strong>{esc(a_price)}</strong> / seat / mo (capped at {esc(format_price_short(float(cap), sym))}/mo)"
        return f"<strong>{esc(a_price)}</strong> / seat / mo (published annual/standard rate)"
    cap_note = f", capped at {esc(format_price_short(float(cap), sym))}/mo" if has_cap else ""
    return f"<strong>{esc(a_price)}</strong> / seat / mo billed annually ({esc(m_price)} / seat / mo monthly{cap_note})"


def json_ld_script(payload: dict) -> str:
    # Escape closing script tags defensively
    serialized = json.dumps(payload, ensure_ascii=False).replace("</", "<\\/")
    return f'<script type="application/ld+json">{serialized}</script>'


def render_head(
    *,
    title: str,
    description: str,
    canonical_url: str,
    robots: str | None,
    breadcrumb_ld: dict,
    extra_css: str = COMPARE_PAGE_CSS,
) -> str:
    robots_tag = f'\n  <meta name="robots" content="{esc(robots)}">' if robots else ""
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{esc(title)}</title>
  <meta name="description" content="{esc(description)}">
  <link rel="canonical" href="{esc(canonical_url)}">{robots_tag}
  <meta property="og:title" content="{esc(title)}">
  <meta property="og:description" content="{esc(description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="{esc(canonical_url)}">
  <meta name="twitter:card" content="summary">
  <meta name="twitter:title" content="{esc(title)}">
  <meta name="twitter:description" content="{esc(description)}">
  <link rel="icon" type="image/svg+xml" href="{FAVICON_DATA_URI}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/style.css">
  {json_ld_script(breadcrumb_ld)}
  <style>{extra_css}  </style>
</head>"""


def render_tool_panel(tool: dict, sym: str) -> str:
    full_name = f"{tool['name']} {tool['planName']}".strip()
    badge_cls = "seo-tool-badge is-value" if tool.get("isRecommended") else "seo-tool-badge"
    badge_text = "Recommended value pick" if tool.get("isRecommended") else "Current benchmark"
    features_html = "\n".join(f"            <li>{esc(f)}</li>" for f in tool.get("features", []))
    resolved_link = resolve_tool_link(tool)
    if resolved_link:
        cta_cls = "btn btn-accent" if tool.get("isRecommended") else "btn btn-secondary"
        cta_label = f"View {tool['name']} plan"
        cta_html = (
            f'<a href="{esc(resolved_link["url"])}" class="{cta_cls}" target="_blank" '
            f'rel="{esc(resolved_link["rel"])}">{esc(cta_label)}</a>'
        )
    else:
        cta_html = '<span class="seo-tool-badge">Link unavailable</span>'

    return f"""        <article class="seo-card">
          <div class="seo-tool-head">
            <h3 class="seo-tool-title">{esc(full_name)}</h3>
            <span class="{badge_cls}">{esc(badge_text)}</span>
          </div>
          <p class="seo-price-line">{price_summary_html(tool, sym)}</p>
          <p class="seo-section-copy">{esc(tool.get("summary", ""))}</p>
          <ul class="seo-features">
{features_html}
          </ul>
          <div class="seo-card-actions">
            {cta_html}
          </div>
        </article>"""


def render_pair_page(pair: dict, meta: dict, category: dict, same_cat_pairs: list[dict]) -> str:
    cur = pair["current"]
    alt = pair["alternative"]
    slug = pair["slug"]
    sym = meta.get("currencySymbol", "$")
    currency = meta.get("currency", "USD")
    last_updated = meta.get("lastUpdated", "")
    pricing_note = meta.get("pricingNote", "")
    affiliate_disclosure = meta.get("affiliateDisclosure", "")

    cur_full = f"{cur['name']} {cur['planName']}".strip()
    alt_full = f"{alt['name']} {alt['planName']}".strip()
    canonical_url = f"{SITE_ORIGIN}/compare/{slug}/"

    # Benchmark 10-seat savings
    cur_m_10 = calculate_tool_monthly_cost(cur, "monthly", BENCHMARK_SEATS) * 12
    cur_a_10 = calculate_tool_monthly_cost(cur, "annual", BENCHMARK_SEATS) * 12
    alt_a_10 = calculate_tool_monthly_cost(alt, "annual", BENCHMARK_SEATS) * 12
    save_annual_10 = cur_a_10 - alt_a_10
    save_vs_monthly_10 = cur_m_10 - alt_a_10
    save_pct_10 = (save_annual_10 / cur_a_10) if cur_a_10 > 0 else 0.0

    title = f"{cur['name']} vs {alt['name']}: Annual Cost & Savings Comparison"
    if save_annual_10 > 0:
        description = (
            f"Compare {cur_full} vs {alt_full} across 1 to 50 seats. Save about "
            f"{format_money(save_annual_10, sym)}/year ({format_percent(save_pct_10)}) for a {BENCHMARK_SEATS}-seat team on annual billing."
        )
    else:
        description = (
            f"Compare {cur_full} vs {alt_full} monthly and annual pricing across 1, 5, 10, 25, and 50 seats."
        )

    robots = "noindex, nofollow" if pair["has_placeholder"] else "index, follow"
    breadcrumb_ld = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Calculator", "item": f"{SITE_ORIGIN}/"},
            {"@type": "ListItem", "position": 2, "name": "Comparisons", "item": f"{SITE_ORIGIN}/compare/"},
            {"@type": "ListItem", "position": 3, "name": f"{cur['name']} vs {alt['name']}", "item": canonical_url},
        ],
    }

    rows_html = []
    for seats in TEAM_SIZES:
        c_m = calculate_tool_monthly_cost(cur, "monthly", seats) * 12
        c_a = calculate_tool_monthly_cost(cur, "annual", seats) * 12
        a_m = calculate_tool_monthly_cost(alt, "monthly", seats) * 12
        a_a = calculate_tool_monthly_cost(alt, "annual", seats) * 12
        net_vs_annual = c_a - a_a
        net_vs_monthly = c_m - a_a
        row_cls = ' class="is-highlight"' if seats == BENCHMARK_SEATS else ""
        sav_cls = "savings-pos" if net_vs_annual > 0 else ("savings-neg" if net_vs_annual < 0 else "")
        seat_label = f"{seats} {'seat' if seats == 1 else 'seats'}"
        if seats == BENCHMARK_SEATS:
            seat_label += " (typical)"
        rows_html.append(
            f"""            <tr{row_cls}>
              <td><strong>{esc(seat_label)}</strong></td>
              <td>{esc(format_money(c_m, sym))}<span class="cell-sub">{esc(format_money(c_m / 12, sym))}/mo</span></td>
              <td>{esc(format_money(c_a, sym))}<span class="cell-sub">{esc(format_money(c_a / 12, sym))}/mo</span></td>
              <td><strong>{esc(format_money(a_a, sym))}</strong><span class="cell-sub">{esc(format_money(a_a / 12, sym))}/mo &middot; {esc(format_money(a_m, sym))} mo-billed</span></td>
              <td class="{sav_cls}">{esc(format_money(net_vs_annual, sym))}/yr<span class="cell-sub">{esc(format_money(net_vs_monthly, sym))} vs monthly</span></td>
            </tr>"""
        )

    placeholder_banner = ""
    if pair["has_placeholder"]:
        placeholder_banner = (
            '\n          <p class="seo-placeholder-note">'
            "Draft preview: one or both tools lack a live <code>https://</code> "
            "<code>affiliateUrl</code> or <code>officialUrl</code>, so this page is marked "
            "<code>noindex, nofollow</code> until real links are configured."
            "</p>"
        )

    if same_cat_pairs:
        rel_cards = "\n".join(
            f"""          <a href="/compare/{esc(p['slug'])}/" class="seo-link-card">
            <span class="seo-link-card-title">{esc(p['current']['name'])} vs {esc(p['alternative']['name'])}</span>
            <span class="seo-link-card-sub">{esc(p['current']['planName'])} vs {esc(p['alternative']['planName'])}</span>
            <span class="seo-link-card-meta">{esc(p['benchmark_summary'])}</span>
          </a>"""
            for p in same_cat_pairs
        )
        related_section = f"""    <section class="seo-section" aria-labelledby="related-heading">
      <h2 id="related-heading">More in {esc(category['name'])}</h2>
      <div class="seo-related-grid">
{rel_cards}
      </div>
    </section>"""
    else:
        related_section = ""

    head = render_head(
        title=title,
        description=description,
        canonical_url=canonical_url,
        robots=robots,
        breadcrumb_ld=breadcrumb_ld,
    )

    savings_headline = (
        f"Save {format_money(save_annual_10, sym)}/yr"
        if save_annual_10 > 0
        else f"Difference: {format_money(abs(save_annual_10), sym)}/yr"
    )
    savings_note = (
        f"For {BENCHMARK_SEATS} seats on annual billing ({format_percent(save_pct_10)} lower than {cur['name']}). "
        f"Compared to {cur['name']} billed monthly, that saves {format_money(save_vs_monthly_10, sym)}/yr."
        if save_annual_10 > 0
        else f"For {BENCHMARK_SEATS} seats, {cur_full} annual billing is {format_money(abs(save_annual_10), sym)}/yr lower than {alt_full} annual billing. Check larger team sizes below."
    )

    return f"""{head}
<body>
  <header class="site-header">
    <div class="container header-inner">
      <div class="header-copy">
        <a href="/" class="brand" aria-label="SaaS Cost Calculator Home">
          {BRAND_SVG}
          <span>StackLedger</span>
        </a>
        <h1>{esc(cur['name'])} vs {esc(alt['name'])}</h1>
        <p class="subtitle">Side-by-side annual cost comparison: {esc(cur_full)} compared with {esc(alt_full)} ({esc(category['name'])}).</p>
      </div>
      <div class="header-meta">
        <span class="meta-pill">{esc(currency)} estimates</span>
        {f'<span class="meta-pill">Updated {esc(last_updated)}</span>' if last_updated else ''}
      </div>
    </div>
  </header>

  <main class="container main-content">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Calculator</a>
      <span aria-hidden="true">/</span>
      <a href="/compare/">Comparisons</a>
      <span aria-hidden="true">/</span>
      <span aria-current="page">{esc(cur['name'])} vs {esc(alt['name'])}</span>
    </nav>

    <section class="seo-hero-grid" aria-label="Savings summary">
      <div class="seo-card">
        <p class="seo-eyebrow">Why teams consider switching</p>
        <p class="seo-reason">{esc(cur.get('alternativeReason', ''))}</p>
        <div class="seo-meta-row">
          <span class="meta-pill">{esc(cur['name'])}: {esc(billing_model_label(cur, sym))}</span>
          <span class="meta-pill">{esc(alt['name'])}: {esc(billing_model_label(alt, sym))}</span>
        </div>{placeholder_banner}
      </div>
      <div class="seo-card seo-card-accent">
        <p class="seo-eyebrow">{BENCHMARK_SEATS}-seat annual benchmark</p>
        <p class="seo-hero-value">{esc(savings_headline)}</p>
        <p class="seo-hero-note">{esc(savings_note)}</p>
      </div>
    </section>

    <section class="seo-section" aria-labelledby="table-heading">
      <h2 id="table-heading">Multi-team-size cost comparison</h2>
      <p class="seo-section-copy">Annualized 12-month totals calculated using the same formula as the interactive calculator (supports per-seat, flat, and tiered base pricing).</p>
      <div class="table-scroll">
        <table class="compare-table">
          <thead>
            <tr>
              <th scope="col">Team size</th>
              <th scope="col">{esc(cur['name'])} monthly (12 mo)</th>
              <th scope="col">{esc(cur['name'])} annual (12 mo)</th>
              <th scope="col">{esc(alt['name'])} annual (12 mo)</th>
              <th scope="col">Net yearly savings</th>
            </tr>
          </thead>
          <tbody>
{chr(10).join(rows_html)}
          </tbody>
        </table>
      </div>
      <p class="seo-note-box">{esc(pricing_note)}{f' Last updated: {esc(last_updated)}.' if last_updated else ''}</p>
    </section>

    <section class="seo-section" aria-labelledby="plans-heading">
      <h2 id="plans-heading">Plan breakdown &amp; key features</h2>
      <div class="seo-pair-grid">
{render_tool_panel(cur, sym)}
{render_tool_panel(alt, sym)}
      </div>
    </section>

{related_section}

    <div class="seo-back-row">
      <a href="/" class="btn btn-primary">Open interactive calculator</a>
      <a href="/compare/" class="btn btn-secondary">All {esc(category['name'])} &amp; SaaS comparisons</a>
    </div>
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <p class="disclosure-text"><strong>Affiliate disclosure:</strong> {esc(affiliate_disclosure)}</p>
      <p class="footer-note">Built as a fast, zero-dependency static calculator.</p>
    </div>
  </footer>
</body>
</html>
"""


def render_directory_page(
    categories: list[dict],
    pairs: list[dict],
    meta: dict,
    *,
    noindex: bool,
) -> str:
    canonical_url = f"{SITE_ORIGIN}/compare/"
    title = "SaaS Tool Cost Comparisons — StackLedger"
    description = (
        f"Browse all {len(pairs)} side-by-side SaaS pricing and annual savings comparisons across "
        f"{len(categories)} software categories."
    )
    robots = "noindex, nofollow" if noindex else "index, follow"
    breadcrumb_ld = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Calculator", "item": f"{SITE_ORIGIN}/"},
            {"@type": "ListItem", "position": 2, "name": "Comparisons", "item": canonical_url},
        ],
    }

    groups_html = []
    for cat in categories:
        cat_pairs = [p for p in pairs if p["category_id"] == cat["id"]]
        if not cat_pairs:
            continue
        cards = "\n".join(
            f"""          <a href="/compare/{esc(p['slug'])}/" class="seo-link-card">
            <span class="seo-link-card-title">{esc(p['current']['name'])} vs {esc(p['alternative']['name'])}</span>
            <span class="seo-link-card-sub">{esc(p['current']['planName'])} vs {esc(p['alternative']['planName'])}</span>
            <span class="seo-link-card-meta">{esc(p['benchmark_summary'])}</span>
          </a>"""
            for p in cat_pairs
        )
        groups_html.append(
            f"""    <section class="seo-cat-group" aria-labelledby="cat-{esc(cat['id'])}">
      <div class="category-group-head">
        <h2 class="category-title" id="cat-{esc(cat['id'])}">{esc(cat['name'])}</h2>
        <p class="category-desc">{esc(cat.get('description', ''))}</p>
      </div>
      <div class="seo-related-grid">
{cards}
      </div>
    </section>"""
        )

    placeholder_banner = ""
    if noindex:
        placeholder_banner = (
            '\n    <p class="seo-placeholder-note" style="margin-bottom:20px;">'
            "Draft directory: comparison pairs do not yet have live <code>https://</code> "
            "<code>affiliateUrl</code> or <code>officialUrl</code> values for both tools and are marked "
            "<code>noindex, nofollow</code> until real links are configured."
            "</p>"
        )

    last_updated = meta.get("lastUpdated", "")
    currency = meta.get("currency", "USD")
    head = render_head(
        title=title,
        description=description,
        canonical_url=canonical_url,
        robots=robots,
        breadcrumb_ld=breadcrumb_ld,
    )

    return f"""{head}
<body>
  <header class="site-header">
    <div class="container header-inner">
      <div class="header-copy">
        <a href="/" class="brand" aria-label="SaaS Cost Calculator Home">
          {BRAND_SVG}
          <span>StackLedger</span>
        </a>
        <h1>SaaS Tool Cost Comparisons</h1>
        <p class="subtitle">Side-by-side annual billing comparisons for {len(pairs)} popular software pairs across {len(categories)} categories.</p>
      </div>
      <div class="header-meta">
        <span class="meta-pill">{esc(currency)} estimates</span>
        {f'<span class="meta-pill">Updated {esc(last_updated)}</span>' if last_updated else ''}
      </div>
    </div>
  </header>

  <main class="container main-content">
    <nav class="breadcrumbs" aria-label="Breadcrumb">
      <a href="/">Calculator</a>
      <span aria-hidden="true">/</span>
      <span aria-current="page">Comparisons</span>
    </nav>{placeholder_banner}

{chr(10).join(groups_html)}

    <div class="seo-back-row" style="margin-top:28px;">
      <a href="/" class="btn btn-primary">Open interactive calculator</a>
    </div>
  </main>

  <footer class="site-footer">
    <div class="container footer-inner">
      <p class="disclosure-text"><strong>Affiliate disclosure:</strong> {esc(meta.get('affiliateDisclosure', ''))}</p>
      <p class="footer-note">Built as a fast, zero-dependency static calculator.</p>
    </div>
  </footer>
</body>
</html>
"""


def inject_home_links(source_html: str, pairs: list[dict]) -> str:
    links_items = "\n".join(
        f'          <li><a href="/compare/{esc(p["slug"])}/">{esc(p["current"]["name"])} vs {esc(p["alternative"]["name"])}</a></li>'
        for p in pairs
    )
    style_block = f"{INJECT_STYLE_START}\n{HOME_LINKS_CSS.strip()}\n  {INJECT_STYLE_END}"
    links_block = f"""  {INJECT_LINKS_START}
  <section class="container seo-links-section" aria-labelledby="compare-pairs-heading">
    <div class="seo-links-card">
      <div class="seo-links-head">
        <h2 id="compare-pairs-heading">Compare SaaS Tool Pairs</h2>
        <a href="/compare/">View all {len(pairs)} comparisons &rarr;</a>
      </div>
      <ul class="seo-links-grid">
{links_items}
      </ul>
    </div>
  </section>
  {INJECT_LINKS_END}"""

    html_out = source_html

    # Replace existing injected blocks if re-run
    html_out = re.sub(
        rf"\s*{re.escape(INJECT_STYLE_START)}.*?{re.escape(INJECT_STYLE_END)}",
        "",
        html_out,
        flags=re.DOTALL,
    )
    html_out = re.sub(
        rf"\s*{re.escape(INJECT_LINKS_START)}.*?{re.escape(INJECT_LINKS_END)}",
        "",
        html_out,
        flags=re.DOTALL,
    )

    if "</head>" not in html_out:
        raise ValueError("index.html is missing </head>")
    html_out = html_out.replace("</head>", f"  {style_block}\n</head>", 1)

    footer_match = re.search(r"([ \t]*<footer\b)", html_out)
    if not footer_match:
        raise ValueError("index.html is missing <footer>")
    insert_at = footer_match.start()
    html_out = html_out[:insert_at] + links_block + "\n\n" + html_out[insert_at:]
    return html_out


def write_sitemap(out_path: Path, urls: list[str], lastmod: str | None) -> None:
    ns = "http://www.sitemaps.org/schemas/sitemap/0.9"
    ET.register_namespace("", ns)
    urlset = ET.Element(f"{{{ns}}}urlset")
    for url in urls:
        url_el = ET.SubElement(urlset, f"{{{ns}}}url")
        loc_el = ET.SubElement(url_el, f"{{{ns}}}loc")
        loc_el.text = url
        if lastmod:
            mod_el = ET.SubElement(url_el, f"{{{ns}}}lastmod")
            mod_el.text = lastmod
    tree = ET.ElementTree(urlset)
    ET.indent(tree, space="  ")
    tree.write(out_path, encoding="utf-8", xml_declaration=True)


def write_robots(out_path: Path) -> None:
    content = (
        "User-agent: *\n"
        "Allow: /\n"
        "\n"
        f"Sitemap: {SITE_ORIGIN}/sitemap.xml\n"
    )
    out_path.write_text(content, encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Build programmatic SEO comparison pages.")
    parser.add_argument("--data", default="data.json", help="Path to data.json")
    parser.add_argument("--out", default="dist", help="Output directory (e.g. dist)")
    args = parser.parse_args()

    data_path = Path(args.data)
    out_dir = Path(args.out)

    if not data_path.is_file():
        print(f"ERROR: Data file not found: {data_path}", file=sys.stderr)
        return 1

    with data_path.open("r", encoding="utf-8") as f:
        data = json.load(f)

    meta = data.get("meta", {})
    categories = data.get("categories", [])
    tools = data.get("tools", [])
    sym = meta.get("currencySymbol", "$")
    category_map = {c["id"]: c for c in categories}
    tool_map = {t["id"]: t for t in tools}

    pairs: list[dict] = []
    for tool in tools:
        alt_id = tool.get("alternativeId")
        if not alt_id:
            continue
        alt = tool_map.get(alt_id)
        if not alt:
            print(f"ERROR: Broken alternativeId '{alt_id}' on tool '{tool.get('id')}'", file=sys.stderr)
            return 1
        slug = f"{tool['id']}-vs-{alt['id']}"
        has_placeholder = not (is_tool_ready(tool) and is_tool_ready(alt))

        cur_a_10 = calculate_tool_monthly_cost(tool, "annual", BENCHMARK_SEATS) * 12
        alt_a_10 = calculate_tool_monthly_cost(alt, "annual", BENCHMARK_SEATS) * 12
        diff_10 = cur_a_10 - alt_a_10
        if diff_10 > 0:
            summary = f"Save ~{format_money(diff_10, sym)}/yr ({BENCHMARK_SEATS} seats)"
        else:
            summary = f"{BENCHMARK_SEATS}-seat diff: {format_money(abs(diff_10), sym)}/yr"

        pairs.append(
            {
                "slug": slug,
                "category_id": tool["category"],
                "current": tool,
                "alternative": alt,
                "has_placeholder": has_placeholder,
                "benchmark_summary": summary,
            }
        )

    out_dir.mkdir(parents=True, exist_ok=True)
    compare_root = out_dir / "compare"
    compare_root.mkdir(parents=True, exist_ok=True)

    placeholder_pairs = 0
    indexable_urls = [f"{SITE_ORIGIN}/"]

    for pair in pairs:
        if pair["has_placeholder"]:
            placeholder_pairs += 1
            print(
                f"WARNING: Missing live https:// affiliateUrl/officialUrl for pair '{pair['slug']}' -> emitting noindex, nofollow"
            )
        cat = category_map.get(pair["category_id"], {"id": pair["category_id"], "name": pair["category_id"]})
        same_cat = [p for p in pairs if p["category_id"] == pair["category_id"] and p["slug"] != pair["slug"]]
        page_html = render_pair_page(pair, meta, cat, same_cat)
        page_dir = compare_root / pair["slug"]
        page_dir.mkdir(parents=True, exist_ok=True)
        (page_dir / "index.html").write_text(page_html, encoding="utf-8")

        if not pair["has_placeholder"]:
            indexable_urls.append(f"{SITE_ORIGIN}/compare/{pair['slug']}/")

    indexable_pair_count = len(pairs) - placeholder_pairs
    directory_noindex = indexable_pair_count == 0
    directory_html = render_directory_page(categories, pairs, meta, noindex=directory_noindex)
    (compare_root / "index.html").write_text(directory_html, encoding="utf-8")
    if not directory_noindex:
        indexable_urls.insert(1, f"{SITE_ORIGIN}/compare/")

    # Inject static links into <out>/index.html without mutating source index.html
    out_index = out_dir / "index.html"
    src_index = out_index if out_index.is_file() else data_path.parent / "index.html"
    if not src_index.is_file():
        print(f"ERROR: Source index.html not found at {src_index}", file=sys.stderr)
        return 1
    injected = inject_home_links(src_index.read_text(encoding="utf-8"), pairs)
    out_index.write_text(injected, encoding="utf-8")

    lastmod = parse_lastmod(meta.get("lastUpdated"))
    write_sitemap(out_dir / "sitemap.xml", indexable_urls, lastmod)
    write_robots(out_dir / "robots.txt")

    link_counts = {"affiliate": 0, "official": 0, "pending": 0}
    for tool in tools:
        resolved = resolve_tool_link(tool)
        if resolved:
            link_counts[resolved["kind"]] += 1
        else:
            link_counts["pending"] += 1

    print(
        f"SEO build complete: {len(pairs)} comparison pages, "
        f"{placeholder_pairs} noindex placeholder pair(s), "
        f"{len(indexable_urls)} sitemap URL(s), output={out_dir}"
    )
    print(
        f"Tool link audit: {link_counts['affiliate']} affiliate, "
        f"{link_counts['official']} official, {link_counts['pending']} pending/placeholder"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
