# Phase 4 — Online catalog

Status: **approved 2026-12-10 ("approved, start building 4.1, let owner choose what do on price").** Plan §16 Phase 4, §3 (online catalog row).

Owner's decision (2026-12-10): Phase 4 is **the online catalog only**.
- **The owner chooses what is shown,** not every product.
- **It has a TikTok link.**
- **No WhatsApp owner bot** and **no dynamic Fonepay QR**: both are removed from the roadmap.

Built locally like everything else; it goes live with 0c.

## 1. What a customer sees

A public page at `femina.hisabsar.com/shop`. There is no login, and it opens fast on a cheap phone on
mobile data.

- **The list:**
  - the shop's logo, name, address and phone;
  - buttons for WhatsApp and the shop's TikTok;
  - category chips (Indian, Pakistani, …);
  - one tile per chosen kurtha: photo, name, price (Q32), and "Sold out" when nothing is left (Q33).
- **One kurtha** (`/shop/A-12`):
  - its photos, switching with the colour;
  - the fabric and description;
  - the sizes and colours in stock (Q33);
  - the price;
  - **Ask on WhatsApp**, which opens WhatsApp with "Hello, is Kurtha A-12 (M, Maroon) available?
    femina.hisabsar.com/shop/A-12" typed in;
  - **Watch on TikTok**, when the owner added a video link for it (Q34).
- **Shared on WhatsApp, Facebook or TikTok,** a link shows a preview (Open Graph): the photo, the name
  and the price.
- English or Nepali with a switch, in light or dark following the phone. Nothing about stock counts,
  costs, customers or bills is ever on the page.

## 2. What the owner does

- **Product editor:**
  - a switch, **Show in the online catalog** (the field `show_online` already exists, off for every
    product);
  - a **TikTok video** link for that product, optional.
- **Online catalog screen** (the empty "Online catalog" item in the menu today):
  - the catalog on or off for the whole shop;
  - show prices or "Ask for price" (Q32);
  - the WhatsApp number customers write to (Q35);
  - the shop's TikTok profile link;
  - **the list of products with a switch on each**, a search, and the count shown;
  - "Open the catalog" to see it as customers do;
  - a "Copy link" button.
- Products list: an "Online" badge on the ones shown, and a filter for them.

## 3. How it is built (the choices to approve)

| Choice | I propose | Why |
| --- | --- | --- |
| The public page | **Rendered by the server** (Django templates, its own small CSS with the brand's colours and fonts), not part of the React app | A customer should not download the POS (about 330 KB of JavaScript) to see five kurthas. Share previews need the photo and name in the HTML itself, which link previews read without running JavaScript. Target: under 50 KB before photos, Lighthouse ≥ 95. ADR 0018. |
| Address | `/shop` and `/shop/<design code>` on the shop's own subdomain | The shop comes from the subdomain, as everywhere (tenant isolation). Caddy sends `/shop` to Django, like `/api`. |
| What is public | Only products with `show_online` and still on sale, and only these fields: name, Nepali name, code, category, fabric, description, photos, prices, the sizes and colours in stock (yes or no) | A new serializer lists the fields one by one. A test fails if a cost, a stock count or a barcode ever appears. |
| Live stock | Read when the page is asked for, cached 60 s | A size sold at the counter disappears within a minute. |
| TikTok | **Links only**, opening TikTok; no embedded player | An embedded player loads TikTok's scripts and trackers, slows the page, and would need the security policy (CSP) opened for TikTok. A link does none of that. |
| Abuse | Per-address rate limit on `/shop`; no forms; the catalog off means 404 | It is the only part anyone can reach without logging in. |
| New fields | `Product.tiktok_url`; shop settings `catalog_on`, `catalog_prices`, `catalog_whatsapp`, `catalog_tiktok` | One migration, backwards-compatible (an empty default). |

## 4. Questions for the owner

Answered 2026-12-10: Q33 to Q36 as proposed; Q32 changed by the owner.


| # | Question | I propose |
| --- | --- | --- |
| Q32 | Show prices on the catalog, or "Ask for price"? (plan §17) | **Owner: the shop chooses, on the Online catalog screen.** Show prices (when sizes cost differently, "from NPR 2,450"), or "Ask for price" with the WhatsApp button. Shown by default. |
| Q33 | What about stock? | **Show which sizes and colours are in stock, never how many.** A chosen kurtha with nothing left shows "Sold out", with Ask on WhatsApp still there, and comes back by itself when stock comes in. |
| Q34 | The TikTok link: the shop's profile, a video per kurtha, or both? | **Both, each optional:** the profile in the page header, and "Watch on TikTok" on a kurtha whose video link the owner pasted. |
| Q35 | Which WhatsApp number do customers write to? | **A number set on the Online catalog screen, the shop's phone by default.** |
| Q36 | Order of the kurthas | **Newest first**, by when the product was added; categories as chips. |

## 5. Milestones (one branch each)

| # | Branch | Contents |
| --- | --- | --- |
| 4.1 | `feat/catalog-owner` | Fields and migration; product editor switch and TikTok link; Online catalog screen (settings, product switches); API with `catalog.edit`; Products badge and filter; tests (unit, API, cross-tenant, query count), e2e, screenshots |
| 4.2 | `feat/catalog-public` | The public pages (`/shop`, `/shop/<code>`): templates, CSS, Open Graph, English and Nepali, light and dark; rate limit; Caddy route and Vite proxy; tests for public fields only, a hidden product returning 404, another shop's product never shown, the catalog switched off; Lighthouse and page-weight checks; e2e on phone and laptop |
| 4.3 | `docs/catalog` | ADR 0018; `docs/how-it-works/online-catalog.md`; diagrams (ER: the new fields; DFD level 0: Visitor; use case: Customer; component: the public pages); the plan's roadmap without the bot and the dynamic QR; As built |

Each ends with lint, typecheck, tests and e2e on every device, as in Phase 3.

## 6. Not in this phase

- Ordering, a cart or delivery on the catalog (plan: not in scope).
- An embedded TikTok player, or Instagram and Facebook links (easy to add later the same way).
- A custom domain such as `femina.com.np` (with 0c, if wanted).

## 7. As built

### 4.1 Owner side (2026-12-10)

- **Fields:** `Product.tiktok_url` (migration `catalog/0005`, empty by default); `show_online` and
  `description` were already there. Shop settings in `Tenant.settings`: `catalog_on` (off),
  `catalog_prices` (`show` or `ask`, Q32 as the owner changed it), `catalog_whatsapp` and
  `catalog_tiktok`. `catalog/online.py` reads them with their defaults and checks a TikTok link
  (https on `tiktok.com`) and a WhatsApp number (a Nepali mobile, `+977` dropped).
- **API:** `GET` and `PATCH /catalog/settings` (`catalog.view`, `catalog.edit`) return the settings
  and how many products are shown. `services.update_catalog_settings` locks the shop row, writes
  only what changed and records `catalog.settings_updated` with the changed fields. Products: `tiktokUrl`
  on read and update, and `?online=true|false` on the list.
- **Product editor (Details):** a description, the "Show in the online catalog" switch and a
  TikTok video link, checked before it is sent.
- **Online catalog screen (`/catalog`):** the link with Copy; settings (on, Show prices or Ask for
  price, WhatsApp number with the shop phone as the hint, TikTok profile; only changed fields are
  sent); every product with a switch, search (`/`), and All, Shown or Not shown. The toast after a
  switch is a hook callback, so it still shows if a new search replaces the row while it saves.
- **Products:** an "Online" badge on shown products and an "Online only" filter, remembered like
  the others. The shell's "coming soon" placeholder is gone; every module now has a screen.
- **Tests:** API (defaults, saving and audit, wrong values, permissions, choosing products, the
  online filter, the count, cross-tenant), query budget for the new read, `lib/tiktok`, and
  `online-catalog.spec.ts` (settings kept after a reload; a product chosen in the editor, switched
  off and on from the catalog screen, found by the filters) on all seven devices, with axe and the
  48 px check on touch. The query-budget test now pins `PULL_LAG` to zero: new products fell inside
  the lag on a fast run and skipped the photo prefetch, so the count moved by one.

### 4.2 Public pages (2026-12-10)

- `/shop` and `/shop/<code>` (`catalog/shop_views.py`, templates in `catalog/templates/shop/`),
  public fields only through `catalog/shop.py`, `selectors.public_products` (4 queries).
- The list: logo or initial, name, address, WhatsApp, Call, TikTok; category chips when there are
  two or more; tiles with photo, name, price or "Ask for price", "Sold out". The product: photos
  for the chosen colour, code, fabric, description, colours with swatches and sizes (crossed out
  when not in stock), the price, Ask on WhatsApp with the size and colour typed in (Call when the
  shop has no mobile number), Watch on TikTok.
- English and Nepali (`?lang=ne`, Nepali digits), light and dark from the phone, Open Graph.
  `Cache-Control: public, max-age=60`; 120 pages a minute per address, then 429.
- Vite proxies `/shop` to Django; the offline app never answers `/shop`. "Open the catalog" next
  to "Copy link" on the owner's screen.
- **Not done here:** the Caddy route (0c, no Caddyfile yet); Lighthouse (the page is about 10 KB of
  HTML with no scripts).
- **Tests:** `test_shop.py` (10), `shop.spec.ts` on desktop and phone (dark), with axe. Only the
  tests this milestone needs were run (the owner's request, to save time).

### 4.3 Docs (2026-12-10)

- ADR 0018; `docs/how-it-works/online-catalog.md` (row 21); diagrams: ER and class (the new
  product fields), DFD level 0 (the visitor; the dynamic QR and owner bot removed), use cases
  (Customer, the catalog), components (the public pages, Caddy `/shop`); the main plan's Phase 4.
