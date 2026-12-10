# 0018 — The online catalog is rendered by the server, not by the app

- **Status:** accepted
- **Date:** 2026-12-10
- **Decided by:** project owner (Phase 4, `docs/plans/phase-4-catalog.md`)

## Context
Customers open the shop's catalog from a link on WhatsApp, Facebook or TikTok, often on a cheap
phone on mobile data. The POS app is about 330 KB of JavaScript (ADR 0017) and needs a login.
Link previews (Open Graph) are read by bots that do not run JavaScript, so the photo, name and
price must be in the HTML itself.

The page is the only part of Hisabsar anyone can reach without logging in, so it must show only
what the owner chose, and never a cost, a stock count, a barcode or a customer.

## Decision
- **Django templates** at `/shop` and `/shop/<design code>` on the shop's own subdomain. The shop
  comes from the host, as everywhere (tenant isolation). No JavaScript, no forms, no cookies.
  Choosing a colour or size, and the language, are plain links.
- **An allow-list of fields.** The templates get small dataclasses (`catalog/shop.py`), never a
  model. A field reaches the page only if it is listed there. Tests check that costs and barcodes
  never appear.
- **Only chosen products still on sale**, and only sizes and colours still sold. Stock is "in
  stock" or not, never a number. A catalog switched off, a product not chosen or another shop's
  product: the same 404.
- **Fresh enough:** read on each request, `Cache-Control: public, max-age=60`.
- **TikTok as links only.** An embedded player would load TikTok's scripts and trackers and need
  the security policy (CSP) opened for them.
- **A per-address limit** of 120 pages a minute, counted per server process; Caddy can limit too
  at deploy time (0c).
- **Its own small CSS** with the app's colour values (ADR 0010), light and dark following the
  phone. The HTML is about 10 KB before photos.

## Consequences
- The catalog's look is kept by hand in `catalog/templates/shop/base.html`; a colour change in
  `tokens.ts` must be copied there.
- Caddy must send `/shop` to Django, like `/api` (0c). In development Vite proxies it, and the
  offline app never serves `/shop` from its cache.
- Text on the page is in `catalog/shop.py` (English and Nepali), not in the frontend's locale files.
