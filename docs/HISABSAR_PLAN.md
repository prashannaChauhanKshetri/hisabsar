# Hisabsar — Full Build Plan

> Design reference images (SwiftSell Dribbble screenshots, colour palettes, typography sheet) live in
> `docs/design/`. Versions in §4 were updated by ADRs 0002–0005; where an ADR and this plan disagree,
> the ADR wins.

---

## 0. Working agreement (read first)

You are the lead engineer and product designer on Hisabsar. Work like a senior team:

1. **Plan, then build.** Before each phase, write `docs/plans/phase-N.md` (tasks, files, models,
   endpoints, screens, tests, risks). Wait for approval.
2. **Small steps.** One feature per branch and per commit. Keep diffs reviewable (under about 400 lines).
3. **Tests with every change.** Nothing is done until tests pass, types check and lint is clean.
4. **Show, don't tell.** For UI work, run Playwright and show screenshots (section 24) after each step.
5. **Ask when unsure** about business rules; never invent tax, payment or legal behaviour.
6. **Record decisions.** One short ADR in `docs/adr/NNNN-title.md` for every significant choice.
7. **Never** commit secrets, delete financial records, bypass tenant scoping, or add a dependency
   without saying why.

---

## 1. Product summary

Hisabsar (हिसाबसार, "the essence of accounts") is a **multi-tenant retail POS SaaS for small shops in
Nepal**, built on Django + PostgreSQL + React (Mantine), hosted on one AWS Lightsail server.
The first tenant is **Femina**, a single-counter women's clothing shop (kurtas, suits, dupattas) in
Nepalgunj. The same server also hosts the existing app chhapakhata.tech.

**In scope**
- Products with size and colour variants, barcodes and label printing
- Counter billing that **keeps working offline**, with returns and exchanges
- Payments: cash, Fonepay QR (static first, dynamic later), credit, split
- Append-only stock ledger, purchases, supplier and customer credit ledgers, cash book, day close
- Owner dashboard and reports (BS dates, Nepali and English)
- Public online catalog with an "Ask on WhatsApp" button
- Later: WhatsApp owner bot, customer AI agent

**Not in scope now**
- **IRD-certified VAT invoices.** The receipt is a sales record, printed "This is not a tax invoice".
  VAT bills stay on the shop's current method. The schema still follows IRD-style rules (no deletes,
  sequential numbers per fiscal year, audit log) so certification stays possible later.
- Hardware sales, online ordering with delivery, multi-currency.

**Design targets**
- Primary screens: 13–15 inch laptops (1366×768, 1440×900); tablets in touch mode; phones for
  owner views, stock lookup and simple billing.
- Scan to cart < 100 ms; checkout < 1 s; the counter bills for at least 8 hours offline.
- Whole stack (both apps) under 1.6 GB RAM on a 2 GB server, for 2–4 customers in total.

---

## 2. Requirements

### 2.1 Functional (v1 = Phases 0–3)

| Module | Must have (v1) | Later |
| --- | --- | --- |
| Tenancy and accounts | Tenant per shop, subdomain, users, invitations, roles, owner 2FA | Multiple outlets per tenant |
| Catalog | Categories, products, size/colour attributes, variant grid entry, photos per colour, cost and sell price | Bundles, customer price lists |
| Barcodes and labels | Auto barcode per variant, label presets (size and fields), batch print, print from purchase | Scale barcodes |
| Billing (POS) | Scan or search, cart, line and bill discounts within role limits, hold and recall, split payment, receipt print, reprint marked COPY | Loyalty points |
| Returns and exchanges | Return against original bill, exchange in one transaction, refund to cash or credit | Store-credit vouchers |
| Payments | Cash, static Fonepay QR with transaction-ID check, credit | Dynamic Fonepay QR with webhook |
| Inventory | Append-only stock ledger, opening stock, adjustments with reason, stock count by scanning, low-stock alerts | Transfers between outlets |
| Purchasing | Suppliers, purchase entries, cost update, supplier ledger and payments | Purchase orders |
| Customers and ledgers | Customer by phone, purchase history, customer credit ledger, cash book, expenses, day close | Reminders by SMS/WhatsApp |
| Reports and dashboard | Today's sales (cash vs QR), period comparison, best sellers, slow movers (30/60/90 days), staff sales, balances, Excel export | Scheduled emails |
| Online catalog | Public page per tenant, live in-stock sizes, WhatsApp deep link, share previews | Orders and delivery |
| Messaging and AI | — | WhatsApp owner bot (read-only), customer AI agent |
| Platform admin | Create/suspend tenants, usage view, audited impersonation | SaaS billing |

### 2.2 Non-functional

| Area | Target |
| --- | --- |
| Performance | Scan to cart < 100 ms (local cache); checkout < 1 s; API p95 < 300 ms; first load < 3 s on 4G; repeat load < 1 s |
| Offline | Bill, print and take payment for ≥ 8 h offline; sync within 30 s of reconnecting |
| Availability | 99.5% monthly API; the counter does not depend on it while offline |
| Data safety | Nightly encrypted backups (RPO 24 h at v1, 1 h later with WAL-G), RTO 2 h, monthly restore drill |
| Security | OWASP ASVS level 2 for auth and sessions; tenant isolation in app code **and** Postgres RLS |
| Devices | Laptops (primary), 10–12 inch tablets in touch mode, phones |
| Locale | English and Nepali UI; Bikram Sambat (BS) and AD dates; NPR with lakh grouping |
| Accessibility | WCAG 2.1 AA, full keyboard use, 48 px touch targets in touch mode |
| Footprint | Both apps < 1.6 GB RAM on Lightsail Small-2GB |

---

## 3. Architecture

A **modular monolith**: one Django API and one React app, each split into clear domain modules.
No microservices. One server keeps it cheap; modules keep it clean enough to split later.

```text
 Counter PWA (React + Mantine, IndexedDB catalog + outbox)    Owner phone    Catalog visitors
                    \                                           |               /
                     ----------------- Cloudflare (DNS, TLS proxy, CDN for catalog) -----
                                                   |
   AWS Lightsail Small-2GB, Mumbai, Docker Compose
   ┌──────────────────────────────────────────────────────────────────────┐
   │ Caddy: HTTPS, wildcard *.hisabsar.com + chhapakhata.tech, static SPA │
   │   ├── hisabsar-api (Django + DRF + Gunicorn)                         │
   │   ├── hisabsar-worker (Procrastinate jobs)                           │
   │   └── chhapakhata-app (existing)                                     │
   │ PostgreSQL 16 — databases: hisabsar, chhapakhata (RLS on hisabsar)   │
   └──────────────────────────────────────────────────────────────────────┘
        │ Cloudflare R2 (photos, backups)   │ Sentry   │ Fonepay (phase 4)   │ WhatsApp + LLM (phases 4–5)
```

The counter works from its own copy of the catalog and an outbox of unsynced bills, so internet
or server problems never stop billing. The server is the source of truth for stock.

---

## 4. Tech stack

| Layer | Choice |
| --- | --- |
| Language | Python 3.13 (uv), TypeScript 6 strict (ADR 0004) |
| API | Django 5.2 LTS + Django REST Framework + drf-spectacular (OpenAPI 3.1) |
| App server | Gunicorn, 2–3 sync workers |
| Database | PostgreSQL 16, extensions `pg_trgm`, `citext`; one DB per product |
| Jobs | Procrastinate (Postgres-backed queue, Django integration) — **no Redis** |
| Cache | Django local-memory cache; Cloudflare caches the public catalog |
| Files | Cloudflare R2 via django-storages (S3 API); signed uploads |
| Auth | Django sessions + CSRF, django-otp (TOTP), django-axes (lockout), Argon2 hashing |
| Frontend | React 19, Vite 8, Mantine 9, TanStack Router, TanStack Query, Zustand, Mantine Form + Zod (ADR 0002) |
| Tables | mantine-datatable behind our `DataTable` wrapper (ADR 0003) |
| API client | Orval → typed TanStack Query hooks from the OpenAPI schema |
| Offline | vite-plugin-pwa (Workbox) + Dexie (IndexedDB) |
| i18n / dates | i18next (en, ne), nepali-date-converter |
| Proxy | Caddy 2 built with the Cloudflare DNS module (wildcard certificates) |
| Observability | Sentry (backend + frontend), structlog JSON logs, uptime monitor |
| CI/CD | GitHub Actions → GitHub Container Registry → SSH deploy to Lightsail |

---

## 5. Repository layout

```text
hisabsar/
  Makefile                      # make dev | test | lint | typecheck | e2e | schema | client
  docs/  HISABSAR_PLAN.md  adr/  plans/  runbook.md
  backend/
    pyproject.toml  uv.lock  manage.py
    config/  settings/{base,dev,prod,test}.py  urls.py  wsgi.py
    apps/
      core/          # BaseModel, Money helpers, BS dates, pagination, problem+json errors, idempotency
      tenancy/       # Tenant, Outlet, Register, TenantMiddleware, RLS helpers
      accounts/      # User, Membership, Role, Permission, Device, 2FA, PIN override
      catalog/       # Category, Product, Attribute, AttributeValue, Variant, ProductImage, PriceChange
      inventory/     # StockMovement, StockLevel, StockCount, StockCountLine
      sales/         # Sale, SaleLine, SaleHold, BillSequence, numbering, returns
      payments/      # Payment, QrPayment, Fonepay adapter (interface + static + dynamic)
      purchasing/    # Supplier, Purchase, PurchaseLine
      parties/       # Customer, PartyLedgerEntry
      cashbook/      # CashSession, CashMovement, Expense, DailyClosing
      labels/        # LabelPreset, label rendering (PDF / TSPL)
      reporting/     # read-only selectors + report endpoints + Excel export
      storefront/    # public catalog API
      sync/          # pull cursors, push outbox
      audit/         # AuditLog
      platform/      # platform admin, impersonation, feature flags
      messaging/     # WhatsApp + AI (later)
    tests/  conftest.py  factories/
  frontend/
    package.json  pnpm-lock.yaml  vite.config.ts  orval.config.ts
    src/
      app/           # providers, theme.ts, router, i18n, touch mode
      routes/        # route files
      features/      # sell, bills, products, stock, labels, purchases, customers, suppliers,
                     # cashbook, dashboard, reports, settings, auth, catalog-admin
      components/ui/ # design system
      lib/           # money, bs-date, printer, barcode, offline-db, sync
      api/           # generated by Orval (do not edit)
      mocks/         # MSW handlers + seeded fake data
    tests/  e2e/ (Playwright)
    .storybook/
  infra/
    docker-compose.yml  docker-compose.staging.yml  Caddyfile
    caddy/Dockerfile (xcaddy + cloudflare dns)
    backup/  backup.sh  restore.sh  restic.env.example
  .github/workflows/  ci.yml  deploy.yml
```

**Inside each Django app:** `models.py` (data only) · `services.py` (all writes, in
`transaction.atomic`) · `selectors.py` (all reads) · `api/` (serializers, views, permissions, urls)
· `tests/`. Views and serializers stay thin; business rules live in services, so the POS API,
sync endpoint and background jobs share one implementation.

---

## 6. Multi-tenancy

- `Tenant` = one shop business. `Outlet` = a physical shop (one for now). `Register` = one paired
  counter device that bills.
- Tenant resolved from the **subdomain** (`femina.hisabsar.com`) by `TenantMiddleware`, checked
  against the user's `Membership`. No tenant ID is ever accepted from request bodies or query strings.
- **Django layer:** every tenant model inherits `TenantModel` (`tenant` FK, indexed) and uses
  `TenantScopedManager`; services receive `tenant` explicitly. A custom check fails CI if a tenant
  model is queried with `.objects` outside an allow-listed place.
- **Postgres layer (defence in depth):** RLS on every tenant table.

```sql
ALTER TABLE sales_sale ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_sale FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON sales_sale
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
```

  - `ATOMIC_REQUESTS = True`; middleware runs `SET LOCAL app.tenant_id = '<uuid>'` at request start.
  - The app connects as role `hisabsar_app` (not the table owner). Migrations run as `hisabsar_owner`.
  - Background jobs set `app.tenant_id` per task. Platform-admin code uses a separate, audited path.
  - Generate the RLS SQL in a migration helper so every new tenant table gets a policy automatically;
    a test fails if any tenant table lacks one.

---

## 7. Database schema

### 7.1 Global rules
- **UUIDv7 primary keys** (`uuid_utils.uuid7()`): time-ordered, safe to create on the client offline.
- **Money = integer rupees (NPR)** (`BigIntegerField`), never float, never paisa (ADR 0009). Fields end in `_npr`.
- **Every table:** `id`, `tenant_id` (tenant tables), `created_at`, `updated_at`, `created_by_id`.
  `updated_at` drives sync cursors (index `(tenant_id, updated_at, id)`).
- **Financial data is append-only:** sales, payments, stock movements, ledger entries and cash
  movements are never updated in money fields or deleted; mistakes are fixed by reversing entries.
  Catalog and parties use soft delete (`is_active=false`).
- **Constraints in the database**, not only in code (unique, check, FK on delete PROTECT).

### 7.2 Tables (key fields)

**tenancy**
- `tenant`: id, slug (unique, citext), name, legal_name, pan_vat_no, phone, address, logo_key,
  settings (jsonb: currency, language, receipt footer, discount limits, fiscal year start), status, plan
- `outlet`: id, tenant, name, address, is_default
- `register`: id, tenant, outlet, code (`R1`), name, device_id (nullable), is_active

**accounts**
- `user`: id, email (citext unique), phone, full_name, password (argon2), language, is_platform_admin
- `membership`: id, tenant, user, role, outlet (nullable = all), pin_hash, discount_limit_bp, is_active
- `role`: id, tenant (null = system template), name, is_system; `role_permission`: role, permission_code
- `device`: id, tenant, register, name, token_hash, paired_by, last_seen_at, revoked_at
- `login_attempt` (django-axes tables)

**catalog**
- `category`: id, tenant, name, name_ne, parent (nullable), sort_order
- `product`: id, tenant, category, name, name_ne, code (`A-12`), description, slug, hsn (nullable),
  vat_rate_bp (default 1300), is_active, show_online
- `attribute`: id, tenant, name (Size, Colour), kind; `attribute_value`: id, attribute, value, hex (colours), sort_order
- `variant`: id, tenant, product, sku, **barcode** (unique per tenant), size_value, colour_value,
  price_npr, cost_npr, low_stock_level, is_active. Unique `(tenant, product, size_value, colour_value)`.
- `product_image`: id, tenant, product, colour_value (nullable), storage_key, width, height, sort_order
- `price_change`: id, tenant, variant, old_price, new_price, changed_by, reason

**inventory**
- `stock_movement` (append-only): id, tenant, outlet, variant, qty_delta (int), kind
  (OPENING, PURCHASE, SALE, RETURN, ADJUSTMENT, COUNT_CORRECTION, CANCEL_REVERSAL),
  source_type, source_id, unit_cost_npr, reason, user, occurred_at
- `stock_level`: tenant, outlet, variant, on_hand (int), updated_at — unique `(outlet, variant)`;
  updated in the same transaction as each movement with `SELECT … FOR UPDATE`
- `stock_count`: id, tenant, outlet, status (OPEN, POSTED), started_by, posted_at;
  `stock_count_line`: count, variant, expected, counted

**sales**
- `bill_sequence`: register, fiscal_year_bs (`8283`), last_seq — unique `(register, fiscal_year_bs)`
- `sale`: id, tenant, outlet, register, cash_session, **client_uuid** (unique per tenant),
  bill_no (unique per tenant), fiscal_year_bs, seq, kind (SALE, RETURN, EXCHANGE),
  status (COMPLETED, CANCELLED), customer (nullable), original_sale (nullable),
  subtotal_npr, discount_npr, vat_npr, total_npr, cashier, approved_by (nullable),
  cancel_reason, billed_at, synced_at, print_count
  — CHECK: SALE totals ≥ 0; RETURN totals ≤ 0
- `sale_line`: id, sale, variant, product_name_snapshot, size_snapshot, colour_snapshot,
  qty (negative on returns), unit_price_npr, discount_npr, vat_rate_bp, line_total_npr,
  original_line (nullable, for returns)
- `sale_hold`: id, tenant, register, payload (jsonb cart), created_by, expires_at

**payments**
- `payment`: id, tenant, sale, method (CASH, QR_STATIC, QR_DYNAMIC, CREDIT), amount_npr,
  tendered_npr, change_npr, reference (QR txn last 4 / PRN), status (PAID, PENDING, FAILED)
- `qr_payment` (phase 4): id, tenant, prn (unique), amount_npr, status, raw_response (jsonb), sale (nullable)

**purchasing**
- `supplier`: id, tenant, name, phone, pan_vat_no, address, is_active
- `purchase`: id, tenant, outlet, supplier, ref_no, purchased_at, subtotal, discount, total,
  paid_npr, status (DRAFT, POSTED)
- `purchase_line`: purchase, variant, qty, unit_cost_npr, line_total_npr

**parties**
- `customer`: id, tenant, name, phone (unique per tenant), address, notes, credit_limit_npr, is_active
- `party_ledger_entry` (append-only): id, tenant, party_type (CUSTOMER, SUPPLIER), customer / supplier,
  entry_type (SALE_CREDIT, PAYMENT_RECEIVED, PURCHASE_CREDIT, PAYMENT_MADE, OPENING, ADJUSTMENT),
  debit_npr, credit_npr, source_type, source_id, occurred_at, note
  — balance is computed with a window function in selectors (no stored running balance)

**cashbook**
- `cash_session`: id, tenant, register, opened_by, opening_float_npr, opened_at, closed_by,
  closed_at, expected_cash_npr, counted_cash_npr, denominations (jsonb), qr_system_total,
  qr_merchant_total, variance_npr, variance_reason, status
- `cash_movement`: id, tenant, session, kind (CASH_IN, CASH_OUT, EXPENSE), amount_npr, reason
- `expense`: id, tenant, category, amount_npr, paid_from (CASH, BANK), note, occurred_at
- `daily_closing`: id, tenant, outlet, date_bs, totals (jsonb), closed_by

**labels** — `label_preset`: id, tenant, name, width_mm, height_mm, fields (jsonb), barcode_type, columns

**platform** — `audit_log` (append-only: tenant, actor, action, object_type, object_id, before, after,
ip, user_agent, at) · `idempotency_key` (tenant, key, endpoint, response_hash, response_body, created_at;
kept 30 days) · `feature_flag` (tenant, key, enabled) · Procrastinate's own tables.

### 7.3 Indexes
`(tenant_id, barcode)` unique · `(tenant_id, updated_at, id)` on syncable tables ·
`(tenant_id, variant_id, occurred_at)` on stock_movement · `(tenant_id, billed_at)` on sale ·
`(tenant_id, customer_id, occurred_at)` on party_ledger_entry · GIN trigram on product name and code.

---

## 8. Key flows

### 8.1 Checkout (online or offline)
1. **Scan/search:** the scanner types barcode + Enter; `useBarcodeScanner` finds the variant in
   IndexedDB (no network) and adds it to the cart.
2. **Adjust:** quantity, line or bill discount. Above the cashier's limit → manager PIN modal; the
   approver is stored on the sale.
3. **Pay:** cash (tendered, change), QR, credit (requires customer, respects credit limit), or split.
4. **Static QR:** customer screen shows the shop QR with the amount; the cashier confirms in the
   Fonepay merchant app and enters the last 4 digits of the transaction ID (required).
5. **Commit locally:** sale gets `client_uuid` + next local bill number, saved to the Dexie outbox,
   receipt printed. Under 1 s, online or not.
6. **Sync:** outbox pushes to `POST /api/v1/sync/push`. The server checks the idempotency key, then in
   one transaction writes sale, lines, payments, stock movements, ledger entry, and returns server IDs.

### 8.2 Bill numbering (never collides offline)
- Format `{TENANT}-{REGISTER}-{FY}-{SEQ:06d}` e.g. `FEM-R1-8283-000124` (fiscal year 2082/83).
- Each register owns its sequence; the device keeps its own counter, the server validates uniqueness
  of `(register, fiscal_year_bs, seq)` and advances `bill_sequence`.
- Resets on Shrawan 1 (BS fiscal year start). Numbers are never reused; cancelled bills keep theirs.

### 8.3 Returns and exchanges
- Return = new sale with `kind=RETURN`, `original_sale`, negative lines, stock added back.
- Exchange = one transaction with return lines + sale lines; customer pays or receives the difference.
- Server blocks returning more than sold (sum of previous returns per original line).

### 8.4 Offline sync rules

| Data | Direction | Rule |
| --- | --- | --- |
| Products, variants, prices, customers, settings, label presets | Server → device | `GET /sync/pull?cursor=` every 60 s and on reconnect; cursor = (`updated_at`, id) |
| Sales, returns, payments, cash events, new customers | Device → server | `POST /sync/push` in order; each item carries its idempotency key; retries are safe |
| Stock levels | Server → device | Server authoritative; device shows last known level minus its own unsynced sales |
| Conflicts | — | Selling below zero allowed (item already handed over) → "negative stock" alert. Price changed on the server after an offline sale → the price actually charged is kept. |

The outbox item is deleted only after the server confirms it. Owner gets an alert if any device has
unsynced bills older than 1 hour.

### 8.5 Stock ledger
- Every change is a `stock_movement`; adjustments need a reason and permission.
- Stock count stores counted quantities and posts only differences (`COUNT_CORRECTION`).
- Nightly job re-sums movements into `stock_level`; any drift → Sentry alert.

### 8.6 QR payments
- **Phase 1 (static):** manual confirmation with transaction-ID last 4; day close compares the QR
  total with the merchant-app total.
- **Phase 4 (dynamic):** server requests a QR for the exact amount from the bank's Fonepay billing API
  (merchant secret only on the server); device polls or receives a webhook; payment marked PAID, then
  the sale commits. Timeouts fall back to "verify manually". Each PRN is used once. Implement behind a
  `PaymentProvider` interface so static and dynamic share the flow.

---

## 9. API design

One versioned REST API at `/api/v1/`, OpenAPI by drf-spectacular; the frontend client is generated by
Orval (`make client`). CI fails if the committed schema is out of date.

**Conventions**
- Tenant from the host only. Session cookie (HttpOnly, Secure, SameSite=Lax) + CSRF for the web app;
  registers also send `X-Device-Id` + device token.
- `Idempotency-Key` header **required** on every write that creates money or stock records.
- Errors: RFC 9457 `application/problem+json` → `{type, title, status, detail, code, errors[]}` with
  stable `code` values the UI translates.
- Cursor pagination (`?cursor=&limit=`, max 200); filters (`?search=`, `?updated_since=`); ordering.
- Money as integer rupees (NPR, ADR 0009); timestamps ISO 8601 UTC, plus `bs_date` on documents.
- Rate limits: login 5/min per IP and account; public catalog 60/min per IP; others 600/min per user.
- The server **recomputes all totals** from lines and rejects mismatches.

**Endpoints (v1)**

| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/login`, `/auth/logout`, `/auth/2fa/verify`, `/auth/password/reset`, `GET /auth/me` |
| Tenant and users | `GET/PATCH /tenant`, `GET/POST /users`, `PATCH /users/{id}`, `POST /invitations`, `GET/POST /roles`, `POST /devices/pair`, `POST /devices/{id}:revoke`, `POST /auth/pin-override` |
| Catalog | `GET/POST /categories`, `GET/POST /products`, `GET/PATCH /products/{id}`, `POST /products/{id}/variants:bulk`, `POST /products/{id}/images` (signed upload), `GET /variants?barcode=&search=` |
| Labels | `GET/POST /label-presets`, `POST /labels:render` (PDF or TSPL for variants × quantities) |
| Inventory | `GET /stock-levels`, `GET /stock-movements`, `POST /stock-adjustments`, `POST /stock-counts`, `POST /stock-counts/{id}/lines`, `POST /stock-counts/{id}:post` |
| Sales | `POST /sales`, `GET /sales`, `GET /sales/{id}`, `POST /sales/{id}:cancel`, `POST /sales/{id}:reprint`, `POST /returns`, `GET/POST/DELETE /holds` |
| Payments | `POST /payments/qr/intents`, `GET /payments/qr/intents/{id}`, `POST /webhooks/fonepay` |
| Cash | `POST /cash-sessions:open`, `POST /cash-sessions/{id}:close`, `POST /cash-sessions/{id}/movements`, `GET/POST /expenses`, `GET /daily-closing?date_bs=` |
| Purchasing | `GET/POST /suppliers`, `GET/POST /purchases`, `POST /purchases/{id}:post`, `POST /suppliers/{id}/payments`, `GET /suppliers/{id}/ledger` |
| Customers | `GET/POST /customers`, `GET/PATCH /customers/{id}`, `GET /customers/{id}/ledger`, `POST /customers/{id}/payments`, `GET /customers/{id}/statement.pdf` |
| Reports | `GET /reports/dashboard`, `/reports/sales-summary`, `/reports/best-sellers`, `/reports/slow-movers`, `/reports/staff-sales`, `/reports/payments`, `/reports/{name}:export` |
| Sync | `GET /sync/pull?cursor=`, `POST /sync/push` |
| Public catalog | `GET /public/v1/{tenant}/products`, `/public/v1/{tenant}/products/{slug}` (safe fields only, cache 60 s) |
| Platform | `GET/POST /platform/tenants`, `POST /platform/tenants/{id}:suspend`, `POST /platform/impersonate` |
| Health | `GET /health`, `GET /ready` |

**Example: create a sale**

```json
POST /api/v1/sales
Idempotency-Key: 0193b0a2-7c1e-7d42-9a51-6f0c2e4b9d10

{
  "client_uuid": "0193b0a2-7c1e-7d42-9a51-6f0c2e4b9d10",
  "register_id": "…",
  "bill_no": "FEM-R1-8283-000124",
  "billed_at": "2026-12-01T10:42:00Z",
  "customer_id": null,
  "lines": [{ "variant_id": "…", "qty": 1, "unit_price_npr": 3500, "discount_npr": 200 }],
  "payments": [{ "method": "QR_STATIC", "amount_npr": 3300, "reference": "4821" }],
  "approvals": []
}
```

---

## 10. Security and RBAC

### 10.1 Roles × permissions (codes are fixed in code; roles are editable per tenant)

| Permission | Owner | Manager | Cashier | Stock keeper | Accountant |
| --- | --- | --- | --- | --- | --- |
| `sales.create`, `sales.hold` | ✓ | ✓ | ✓ | – | – |
| `sales.discount_over_limit` | ✓ | ✓ | PIN | – | – |
| `sales.cancel`, `returns.create` | ✓ | ✓ | PIN | – | – |
| `catalog.view` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `catalog.edit`, `prices.edit` | ✓ | ✓ | – | catalog only | – |
| `cost_price.view` | ✓ | optional | – | – | ✓ |
| `stock.adjust`, `stock.count` | ✓ | ✓ | – | ✓ | – |
| `labels.print` | ✓ | ✓ | ✓ | ✓ | – |
| `purchases.create`, `suppliers.pay` | ✓ | ✓ | – | purchases only | – |
| `ledgers.view`, `reports.view` | ✓ | ✓ | own sales | – | ✓ (read-only) |
| `cash.close_session` | ✓ | ✓ | own session | – | – |
| `users.manage`, `settings.edit`, `devices.manage` | ✓ | – | – | – | – |

- DRF permission class `HasPerm("sales.create")` declared on every view; a test enumerates all URLs
  and fails if any view has no explicit permission.
- Discount limits per role (basis points). **Manager PIN override:** 4–6 digits, hashed, only on paired
  devices, stored on the sale and in the audit log.
- Platform admin is outside tenants; impersonation needs a reason, shows a banner, and is audited.

### 10.2 Controls

| Area | Control |
| --- | --- |
| Passwords | Argon2id, min 10 chars, breached-password check, lockout after 5 failures (django-axes) |
| 2FA | TOTP required for owners and platform admins; recovery codes |
| Sessions | HttpOnly, Secure, SameSite=Lax; rotate on login; 12 h idle timeout on back office; "log out all devices" |
| Devices | Pairing by one-time code from the owner; revocable token; POS login only on paired devices |
| Tenant isolation | Middleware + scoped managers + RLS; automated cross-tenant tests on every endpoint |
| Input | DRF serializers validate everything; server recalculates totals; ORM only, no raw SQL with user input |
| Headers (Caddy) | HSTS, strict CSP (self + R2 image host), nosniff, Referrer-Policy, frame-ancestors 'none' |
| Uploads | Images only, ≤ 5 MB, re-encoded to WebP server-side (strips EXIF), signed URLs |
| Webhooks | Signature verification + replay protection (timestamp + id) |
| Secrets | `.env` owned by the deploy user (chmod 600), never in git; rotate on staff change |
| Audit | Append-only audit log: logins, permission changes, price changes, cancellations, overrides, adjustments, exports, impersonation |
| Privacy | No PII in logs or Sentry; per-tenant export and deletion on request; encrypted off-site backups |
| Supply chain | Dependabot, pip-audit, pnpm audit in CI; lock files committed |

---

## 11. Backend implementation rules

- Services are plain functions with typed arguments: `create_sale(*, tenant, register, user, data) -> Sale`.
  They validate, lock (`select_for_update`), write, emit audit entries and enqueue jobs.
- Selectors return querysets or dataclasses; use `select_related`/`prefetch_related`; endpoints have
  query-count tests (`django_assert_max_num_queries`).
- Money helpers: `format_npr(npr)`; VAT by basis points; rounding half-up to the whole rupee, per line (ADR 0009).
- BS dates: `core.bsdate` with `to_bs(date)`, `fiscal_year_bs(date)`; tested across year boundaries.
- Idempotency: decorator `@idempotent` stores key + response; repeat returns the stored response.
- Jobs (Procrastinate): image resize to WebP (thumb 300 px, large 1200 px), report exports, label PDFs,
  nightly stock reconcile, unsynced-bill alerts, backup verification.
- Migrations: backwards-compatible (add nullable → backfill → constrain); `makemigrations --check` in CI.
- Feature flags per tenant for new modules.
- Seed command `manage.py seed_demo femina` creates a realistic demo tenant (500 variants, 60 days of sales).

---

## 12. Frontend and UI/UX

The frontend is one React app for the POS, the back office and the owner's phone views. Attach the reference images when starting this work. Everything below is binding for UI work.

### 12.1 References and what to take from them

**SwiftSell — Retail POS Dashboard (Dribbble, attached screenshots).** Take the overall feel:
a clean clothing-store management UI, generous white space, rounded cards, product imagery,
clear KPI cards and a calm sidebar layout. Do not copy it pixel for pixel; adapt it to our
palette, our modules and Nepali shop workflows.

**Colour palette images (attached).** Cream + slate blue + orange (#e8d8c9, #4b607f, #f3701e)
and Burnt Peach + Deep Steel Blue on cream (#FE8254, #3F5A62). Also take the shape idea from the
Burnt Peach card: large rounded panels with a small "notched" corner tab. Use this notch only as a
signature detail on KPI cards and empty states, never everywhere. (2026-12-10: the owner read the notch as a cut-off corner; it is removed.)

**Typography sheet (attached).** Follow its rules: clear hierarchy, strong contrast,
left alignment, readable line length, maximum 2–3 typefaces, consistency, enough whitespace.

**Competitor: Blanxer POS (blanxer.com/pos-system-nepal).** Match what they do and beat them where they are weak:

| Match (they have it) | Beat (our advantage — make these feel first-class in the UI) |
| --- | --- |
| Scan → bill → print receipt flow | **Works offline**, with a clear sync status badge and an outbox |
| Barcode labels for every product and variant, with label size and visible fields chosen before printing | Label **presets**, batch printing straight from a purchase, live preview at real size |
| Fonepay QR, cash, or a split on one bill; every payment matched to the sale | Static QR with transaction-ID check now; dynamic QR later; credit as a payment method |
| Shift report / close the day | Day close with **denomination counter** and QR-vs-merchant-app check |
| Staff roles for billing, discounts, stock adjustments | Manager **PIN override** at the counter, recorded on the bill |
| Reports by product, staff and payment method | **Customer and supplier credit ledgers**, BS dates, Nepali UI, slow-moving stock by size and colour |

### 12.2 Colour system (tokens, light and dark)

> **Superseded by ADR 0010:** the palette is now teal, gold, cream, sage and maroon, sampled from the
> owner's reference designs. The 60-30-10 rule and the contrast rules below still apply, with gold in
> place of orange.

Use the 60-30-10 rule: **60% warm neutrals (cream / ink), 30% slate and steel blue, 10% orange.**
Orange is the hero: the one colour that marks the main action at the centre of attention —
the **Pay** button, the active navigation item, the selected tab, the focus ring, the key KPI.
Never use orange for large backgrounds or for body text on light surfaces.

Define these as Mantine colour tuples (10 shades, index 5 = base) in `src/app/theme.ts`:

```ts
brand  (orange):     ['#FFF3EA','#FFE1CC','#FFC299','#FFA166','#F98A41','#F3701E','#D95F12','#C2540A','#9A420A','#6E2F08']
slate  (slate blue): ['#EEF1F6','#D9DFEA','#B4C0D3','#8E9FBB','#6C80A0','#4B607F','#3E5069','#314054','#243040','#171F2B']
steel  (steel blue): ['#EDF3F4','#D3E0E3','#A9C1C7','#7FA1AA','#5A7F89','#3F5A62','#344B52','#2A3C42','#1F2D31','#141E21']
cream  (warm paper): ['#FFFDF9','#FBF7F2','#F5EDE3','#EFE3D6','#E8D8C9','#D9C4B0','#BFA68E','#9C836C','#74604E','#4A3D31']
peach  (accent 2):   ['#FFF2EC','#FFE0D3','#FFC3AA','#FFA27F','#FE8254','#F0693A','#D2552A','#AE4421','#86341A','#5E2412']
```

Semantic tokens (CSS variables via Mantine's `light-dark()`; components never use raw hex):

| Token | Light | Dark |
| --- | --- | --- |
| `--hs-bg` (app background) | cream-1 `#FBF7F2` | `#12161D` |
| `--hs-surface` (cards, panels) | `#FFFFFF` | `#1B212B` |
| `--hs-surface-2` (inputs, table header, cart) | cream-2 `#F5EDE3` | `#232B38` |
| `--hs-border` | cream-4 `#E8D8C9` | `#2F3A4A` |
| `--hs-text` | `#1E2633` | cream-3 `#EFE3D6` |
| `--hs-text-2` (secondary) | slate-5 `#4B607F` | `#A9B4C4` |
| `--hs-text-3` (muted, hints) | `#64718A` | `#8592A6` |
| `--hs-primary` (fills) | brand-5 `#F3701E` | brand-5 `#F3701E` |
| `--hs-primary-hover` | brand-6 `#D95F12` | peach-4 `#FE8254` |
| `--hs-primary-text` (orange text/links) | brand-7 `#C2540A` on white, brand-8 `#9A420A` on cream | brand-4 `#F98A41` |
| `--hs-on-primary` (text on orange) | `#1A1F29` (dark ink) | `#1A1F29` |
| `--hs-info` | slate-5 | slate-3 |
| `--hs-success` | `#2F9E6B` | `#46B883` |
| `--hs-warning` | `#C98A00` | `#E0A100` |
| `--hs-danger` | `#D64545` | `#E56A6A` |
| Sidebar | steel-5 `#3F5A62` with cream text | `#151A22` with cream text |

Contrast rule: white text on `#F3701E` is only 2.9:1 and fails WCAG AA, so **text on orange is
always dark ink `#1A1F29`** (5.6:1), exactly like the reference palette card.
Enable Mantine `autoContrast`. Orange used as text must be brand-7 `#C2540A` on white (4.6:1) or brand-8 `#9A420A` on cream (6.2:1).

Dark mode: never pure black, keep the same orange hue, raise surfaces by lightness rather than shadows,
and make chart colours work on both. Provide a theme toggle (Light / Dark / System), stored per device.

Chart palette (in order): brand-5, slate-5, steel-4, peach-4, cream-6, `#2F9E6B`.

### 12.3 Typography

- **UI font: Inter** (variable), with `font-feature-settings: "tnum" 1, "cv11" 1` on all money and numbers.
- **Nepali: Mukta** (pairs well with Inter); set as the fallback after Inter so mixed text renders correctly.
- Optional third font, display only: a condensed bold (e.g. Bebas Neue) for big KPI numbers and
  the notched hero cards. Nowhere else.
- Scale (px / line-height): 12/16 caption · 14/20 body-sm (tables) · 16/24 body · 18/26 h5 · 20/28 h4 ·
  24/32 h3 · 32/40 h2 · 40/48 KPI. Weights 400, 500, 600, 700 only.
- Left-align everything except numbers in tables (right-aligned, tabular). Max line length about 70 characters.
- Money format: `NPR 1,25,000` (lakh grouping, whole rupees), option for Nepali digits (ADR 0009).
- Dates: BS by default (`2083 Mangsir 15`), AD in a tooltip.

### 12.4 Shape, spacing, elevation

- 4 px base unit, 8-point grid. Radius: inputs/buttons 10, cards 16, large panels and sheets 24, chips full.
- Borders 1 px `--hs-border`; shadows very soft and only for floating layers (menus, modals, drawers).
- Density: comfortable on desktop; **touch mode** enlarges (section 12.8).
- No gradients, no glassmorphism, no neon, no emoji icons, no stock-photo illustrations, no lorem ipsum.

### 12.5 Shneiderman's 8 golden rules — applied to this POS (treat as acceptance criteria)

1. **Strive for consistency.** One word per concept everywhere ("Bill", not bill/invoice/receipt mixed;
   "Credit"). Same page header, filter bar, table and empty-state patterns on every module.
   Same shortcut keys everywhere. Primary action always orange and always in the same place.
2. **Enable frequent users to use shortcuts.** Keyboard: F2 or `/` search, F4 pay, F6 customer, F8 hold (Q30; recall from Held carts),
   +/− quantity, Ctrl+D discount, Ctrl+K command palette (Spotlight), Esc close. Show shortcut hints as
   `<Kbd>` chips on buttons on desktop; hide them in touch mode. Recent and favourite products on the POS.
3. **Offer informative feedback.** Scan → short beep + the cart line flashes; item not found → clear
   message with "Create product" action. Sync badge always visible: Online / Offline / Syncing 3 bills.
   Every save shows a toast. Loading uses skeletons that match the final layout.
4. **Design dialogs to yield closure.** Sale ends on a success screen: bill number, total, change due,
   buttons Print · Send on WhatsApp · New sale (Enter). Day close ends with a signed summary.
   Multi-step flows (return, stock count, purchase) show a stepper and a final review step.
5. **Prevent errors.** Pay is disabled until payments equal the total. Numeric keypads and masked money
   inputs. Warn before selling beyond stock (allow with reason). Returns cannot exceed sold quantity.
   Discounts above the role limit require a manager PIN. Destructive actions need typed confirmation.
6. **Permit easy reversal of actions.** Remove a cart line with 5-second Undo. Hold and recall bills.
   Cancel a bill (kept with reason, never deleted). Returns and exchanges in one flow.
   Stock adjustments are reversible entries, shown in the ledger.
7. **Keep users in control.** Nothing auto-submits or auto-prints unless the shop turns it on.
   The cashier can always edit the cart before paying. No surprise redirects; back always works.
8. **Reduce short-term memory load.** The cart, customer and total are always visible on the POS.
   Search results show price, sizes and stock left. Customer chip shows credit balance. Forms prefill
   from the last purchase. Lists remember filters. Bill numbers and dates are always shown together.

### 12.6 App shell and navigation

- **Sidebar** (collapsible to icons; steel blue in light mode): Sell (POS), Bills, Products, Stock,
  Labels, Purchases, Customers & Credit, Suppliers, Cash & Day close, Reports, Online catalog, Settings.
  Active item: orange left bar + orange icon + slightly lighter background.
- **Top bar:** shop name and register (R1), BS date, global search (Ctrl+K), sync badge,
  theme toggle, touch-mode toggle, language EN/ने, user menu.
- **POS route is full-screen** (sidebar hidden, top bar slim) to maximise space on a 13-inch laptop.
- **Phone:** bottom tab bar (Home, Sell, Stock, Bills, More); sheets replace modals.

### 12.7 Screens to build (with the details that matter)

**12.7.1 Sell (POS)** — the most important screen; design it first and best.
- Desktop ≥1280 px: left 40% **cart**, right 60% **catalog**. Tablet landscape: same, touch mode on.
  Tablet portrait: catalog on top, cart below, sticky "Pay Rs X" bar. Phone: search + cart list + sticky pay bar.
- Catalog: autofocused search (scanner input lands here), category chips, product cards (photo,
  name, price, size chips with stock count, greyed when out of stock). Tap a card → **variant picker**
  (size × colour grid showing stock per cell).
- Cart: customer chip (add/search by phone; shows credit balance), lines (thumbnail, name, size and
  colour chips, quantity stepper, unit price, line discount, line total), totals block (subtotal,
  discount, total in 40 px tabular), actions: Hold, Discount, Customer, **Pay (F4)** — the orange
  hero button showing the amount, full width, 56 px tall.
- **Payment drawer:** tabs Cash · QR · Credit · Split. Cash: numeric keypad, quick amounts (Exact,
  500, 1000, 2000, 5000), change due in large type. QR: Femina's static Fonepay QR, amount in 48 px,
  "Show on customer screen" button, input for the last 4 digits of the transaction ID (required).
  Split: add rows until the remaining amount is zero.
- **Success screen:** big check, bill number, total, change, Print / WhatsApp / New sale.
- Offline: same flow, the bill goes to the outbox and the sync badge counts it.

**12.7.2 Bills** — list with filters (BS date range, payment method, staff, status); bill detail with
receipt preview (80 mm), Reprint (marked COPY), Return / Exchange, Cancel with reason.

**12.7.3 Returns and exchanges** — pick bill → select lines and quantities → add new items for an
exchange → settle the difference → confirm.

**12.7.4 Products** — table with expandable variants; product editor with tabs: Details, **Variant grid**
(choose sizes and colours, generate the matrix, fill quantity, price and cost per cell, barcodes auto),
Photos per colour (drag and drop), Stock history.

**12.7.5 Stock** — levels table (low-stock filter, value at cost), **movement ledger** (timeline per
variant: opening, purchase, sale, return, adjustment), adjustment form with reason, **stock count
mode** (scan to count, variance table, post differences).

**12.7.6 Labels** — preset manager (38×25, 50×25, custom mm; fields: shop name, product, size, colour,
price, barcode type), choose items manually or "from purchase #", quantity per variant, **live
preview at real size**, print. Test print button.

**12.7.7 Purchases** — supplier, add lines by scan/search, cost update, paid / partial / due; posts stock and the supplier ledger.

**12.7.8 Customers & Credit / Suppliers** — list with balance badges (green settled, orange due,
red overdue); detail page with a **running-balance ledger** (BS date, reference, debit, credit,
balance), Receive payment / Pay supplier, statement PDF, WhatsApp reminder (later).

**12.7.9 Cash & Day close** — open shift with float; cash in/out; expenses; close: expected vs counted
with a **denomination counter** (Rs 1000, 500, 100, 50, 20, 10, 5, coins), QR total vs merchant app,
variance with reason, sign-off. Printable day summary.

**12.7.10 Dashboard (owner, works on phone)** — KPI cards (Today's sales, Cash vs QR, Bills, Average
bill, Credit outstanding) with one notched hero card; sales trend chart; best sellers with size and
colour; slow movers (30/60/90 days); low stock; recent bills. BS date range filter.

**12.7.11 Reports** — sales summary, by product / size / colour, by staff, by payment method; export to Excel.

**12.7.12 Settings** — shop profile, receipt template with live 80 mm preview, label presets, users and
roles, device pairing, **hardware test** (scan test, test receipt, test label), theme and touch mode.

**12.7.13 Auth** — login, 2FA, device pairing code, manager PIN modal (numeric keypad).

Every list screen needs: empty state (short text + one action), loading skeleton, error state with retry.

### 12.8 Touch mode

- On automatically for `(pointer: coarse)`; switch in top bar and settings; stored per device.
- Implement as a theme override in a `TouchModeProvider`: default component size `md` → `lg`,
  minimum target 48×48 px, base font 16 px, table row height 56 px, wider gaps, no hover-only actions,
  long-press for context menus, on-screen keypad for quantity, cash and PIN.
- Haptics (`navigator.vibrate(10)`) and scan beep, both switchable.

### 12.9 Responsive breakpoints

`xs` <576 phone · `sm` 576–767 large phone · `md` 768–1023 tablet portrait · `lg` 1024–1279 tablet
landscape / small laptop · `xl` 1280–1599 13–15 inch laptop (primary) · `xxl` ≥1600 large screens.
Design for 1366×768 and 1440×900 first, then tablets, then phones.

### 12.10 Motion

150–200 ms ease-out for drawers, toasts and hover; 120 ms flash on a scanned cart line; respect
`prefers-reduced-motion`. No decorative animation.

### 12.11 Accessibility

WCAG 2.1 AA contrast in both themes; visible focus ring (2 px orange, 2 px offset); full keyboard
use; labels on every input; `aria-live` for scan results, sync status and payment totals;
icons always paired with text or an `aria-label`.

### 12.12 Component library (`src/components/ui`, each with a story and a test)

AppShell, Sidebar, TopBar, SyncBadge, CommandPalette, PageHeader, FilterBar, KpiCard (plus notched
variant), StatTrend, DataTable (wrapper over mantine-datatable: sticky header, virtual rows,
column toggles, density, CSV/Excel export), MoneyText, MoneyInput, NumPad, QtyStepper, BsDatePicker,
BsDateRangePicker, StatusBadge (Paid, Partial, Due, Cancelled, Synced, Pending, Offline), VariantChip,
ColourSwatch, ProductCard, VariantPickerGrid, CartLine, CartTotals, PaymentMethodTabs, QrPanel,
DenominationCounter, LedgerTable (running balance), ReceiptPreview (80 mm), LabelPreview (mm-accurate),
EmptyState, Skeletons, ConfirmModal, PinOverrideModal, Kbd hints, ThemeToggle, TouchModeToggle,
LanguageToggle, BottomSheet (phones), Stepper, Toasts. Hooks: `useBarcodeScanner`, `useHotkeys`
map, `useTouchMode`, `useMoneyFormat`, `useBsDate`, `useSyncStatus`.

Use Storybook (or Ladle) to show every component in light, dark and touch mode.

### 12.13 Mock data (realistic, never lorem ipsum)

Shop: Femina, Nepalgunj. Products like "Cotton Kurta Set A-12", "Chanderi Suit C-07",
"Georgette Dupatta D-03", "Girls' Frock F-21". Sizes S, M, L, XL, XXL; colours Maroon, Mustard,
Bottle Green, Peach, Navy, Off-white. Prices Rs 950–6,500. Customers with Nepali names and
98XXXXXXXX phone numbers. Bills numbered `FEM-R1-8283-000124`. Use MSW + a seeded faker.

### 12.14 Code quality and checks

- Structure: `src/app` (providers, theme, router, i18n) · `src/routes` · `src/features/<domain>`
  (api hooks, components, store, tests) · `src/components/ui` · `src/lib` (money, bs-date,
  printer, barcode, offline db). Features never import from each other.
- No raw hex or px in feature code: use theme tokens and Mantine props. No inline styles except layout.
- ESLint (typescript-eslint strict), Prettier, `tsc --noEmit`, Vitest + Testing Library,
  Playwright e2e for: scan → pay cash → print; QR payment; offline sale then sync; return; day close.
- Playwright screenshots of every main screen at 1440×900 (light and dark), 1024×768 touch mode
  and 390×844 phone. Compare against the references and fix anything that looks off.
- Performance: POS route JS under 250 KB gzipped, list virtualisation, route code-splitting,
  Lighthouse performance ≥ 90 on mobile.

---

## 13. Engineering standards

| Area | Backend (Python) | Frontend (TypeScript) |
| --- | --- | --- |
| Package manager | uv + `uv.lock` | pnpm + `pnpm-lock.yaml` |
| Lint / format | Ruff (lint + format) | ESLint (typescript-eslint strict) + Prettier |
| Types | mypy + django-stubs + djangorestframework-stubs (strict on services/selectors) | `strict: true`, no `any`, generated API types only |
| Unit tests | pytest + pytest-django + factory_boy | Vitest + Testing Library |
| Integration | API tests per endpoint: permissions, tenant isolation, idempotency, query counts | MSW-backed feature tests |
| E2E | — | Playwright: login; scan → cash → print; QR payment; offline sale → sync; return/exchange; day close; label print preview |
| Coverage gates | 85% on services + selectors | 70% on features + lib |
| Pre-commit | Ruff, mypy, `makemigrations --check` | ESLint, Prettier, `tsc --noEmit` |
| Components | — | Storybook stories for every UI component in light, dark and touch mode |

**Code rules**
- Business logic only in services/selectors. No logic in serializers, views, signals or React components.
- No N+1 queries; no raw SQL with user input; no float money; no raw hex/px in feature code.
- Conventional commits; small PRs; ADR for big decisions; update `docs/runbook.md` when ops change.
- Every new endpoint ships with: permission, tenant-isolation test, OpenAPI schema, generated client.
- Every new screen ships with: loading, empty and error states; light/dark/touch screenshots; i18n keys in `en` and `ne`.

**Makefile targets:** `dev` (compose up + vite), `test`, `lint`, `typecheck`, `e2e`, `schema`
(export OpenAPI), `client` (Orval), `seed`, `backup`, `restore`.

---

## 14. CI/CD

1. **Pull request:** lint, typecheck, unit + integration tests (Postgres service container with RLS),
   OpenAPI diff check, frontend build, Storybook build, Playwright smoke (desktop + tablet viewports).
2. **Merge to `main`:** build images `hisabsar-api` and `hisabsar-web` (Caddy image with the built
   SPA) for `linux/amd64`, push to GitHub Container Registry, deploy to **staging**.
3. **Release tag `v*`:** deploy to **production**: Lightsail snapshot → SSH → `docker compose pull` →
   `docker compose run --rm api migrate` → `docker compose up -d` → `/ready` health check →
   automatic rollback to the previous tag if it fails.
4. Images are always built in CI, **never on the server** (protects the 2 GB of RAM).

---

## 15. Deployment and operations (AWS Lightsail Small-2GB, Mumbai, $12/month)

> **As built (Phase 0c, ADR 0019):** the owner chose the existing ChhapaKhata EC2 server (t3.small,
> Mumbai, 2 GB) instead of a new Lightsail one. Hisabsar runs as its own Compose project with its own
> PostgreSQL 16, behind a shared edge Caddy; photos are in R2 at the shop's own `/media/` address;
> images are built on the Mac until CI is unblocked. See `docs/deploy.md` and
> `docs/how-it-works/hosting.md`. The sketch below is the original plan.

Both Hisabsar and chhapakhata run on one instance with Docker Compose behind Caddy.

| Container | Role | Memory limit |
| --- | --- | --- |
| caddy | HTTPS (wildcard `*.hisabsar.com` via Cloudflare DNS challenge + `chhapakhata.tech`), static SPA, headers | 64 MB |
| hisabsar-api | Django + Gunicorn (2 workers) | 400 MB |
| hisabsar-worker | Procrastinate | 200 MB |
| chhapakhata-app | existing app | 400 MB |
| postgres | PostgreSQL 16, `shared_buffers=256MB`, two databases | 500 MB |
| **Total** | | ≈ 1.56 GB + 2 GB swap file |

**docker-compose.yml (sketch — complete it):**

```yaml
services:
  caddy:
    image: ghcr.io/OWNER/hisabsar-web:${TAG}
    ports: ["80:80", "443:443"]
    volumes: [caddy_data:/data, caddy_config:/config, ./Caddyfile:/etc/caddy/Caddyfile:ro]
    env_file: .env
    mem_limit: 64m
    restart: unless-stopped
  api:
    image: ghcr.io/OWNER/hisabsar-api:${TAG}
    command: gunicorn config.wsgi -w 2 -b 0.0.0.0:8000 --max-requests 1000 --max-requests-jitter 100
    env_file: .env
    depends_on: [postgres]
    mem_limit: 400m
    restart: unless-stopped
  worker:
    image: ghcr.io/OWNER/hisabsar-api:${TAG}
    command: python manage.py procrastinate worker
    env_file: .env
    depends_on: [postgres]
    mem_limit: 200m
    restart: unless-stopped
  chhapakhata:
    image: ghcr.io/OWNER/chhapakhata:${CHHAPAKHATA_TAG}
    env_file: .env.chhapakhata
    mem_limit: 400m
    restart: unless-stopped
  postgres:
    image: postgres:16-alpine
    command: postgres -c shared_buffers=256MB -c max_connections=40 -c work_mem=4MB
    volumes: [pgdata:/var/lib/postgresql/data]
    env_file: .env.postgres
    mem_limit: 500m
    restart: unless-stopped
volumes: { pgdata: {}, caddy_data: {}, caddy_config: {} }
```

**Caddyfile (sketch):**

```text
{
  email admin@hisabsar.com
}
*.hisabsar.com, app.hisabsar.com {
  tls { dns cloudflare {env.CLOUDFLARE_API_TOKEN} }
  encode zstd gzip
  header {
    Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
    X-Content-Type-Options nosniff
    Referrer-Policy strict-origin-when-cross-origin
    Content-Security-Policy "default-src 'self'; img-src 'self' https://img.hisabsar.com data: blob:; connect-src 'self' https://*.sentry.io; frame-ancestors 'none'"
  }
  handle /api/* { reverse_proxy api:8000 }
  handle /public/* { reverse_proxy api:8000 }
  handle { root * /srv/www; try_files {path} /index.html; file_server }
}
chhapakhata.tech {
  reverse_proxy chhapakhata:8000
}
```

**Domains:** `hisabsar.com` (marketing), `app.hisabsar.com` (login), `{tenant}.hisabsar.com` (shop app),
`{tenant}.hisabsar.com/shop` (public catalog), `img.hisabsar.com` (R2 public bucket for product images).

**Backups and recovery**
- Nightly `pg_dump -Fc` of both databases → restic (encrypted) → Cloudflare R2; keep 30 daily, 12 monthly.
- Lightsail snapshot before every production deploy (keep last 3).
- Later (before tenant 3): WAL-G continuous archiving to R2 (RPO ≈ 1 h).
- **Monthly restore drill** into a scratch DB + smoke tests; document in `docs/runbook.md`.

**Environments:** local (Compose + seed data) · staging (second Compose project, own DB) · production (tagged releases only).

**Cost control:** AWS budget alert at $15/month; check `docker stats` monthly; move to Lightsail
Medium-4GB ($24) when memory stays above 80% or at about 10 tenants.

**Observability:** Sentry (tenant + release tags, no PII); structlog JSON logs with request ID (also
shown in UI error toasts); `/health` + `/ready` checked every minute by an uptime monitor; daily job
alerts for unsynced bills > 1 h, negative stock, stock drift, failed backups.

---

## 16. Phases and tasks

Weeks assume one developer full time. Each phase ends with a demo on Femina's data and a tagged release.

### Phase 0 — Foundations (weeks 1–2)
- [ ] Monorepo, Makefile, pre-commit, CI pipeline, Docker Compose (local + prod), Caddy image
- [ ] Django project, settings split, `core` (BaseModel, Money, BS dates, errors, pagination, idempotency)
- [ ] `tenancy` + RLS migration helper + middleware; `accounts` (users, memberships, roles, permissions, 2FA, devices)
- [ ] OpenAPI + Orval pipeline; auth endpoints
- [ ] Frontend: theme tokens (light/dark), fonts, touch mode, AppShell, Sidebar, TopBar, SyncBadge, i18n, router, login/2FA screens
- [ ] Storybook with first components; Playwright screenshot harness
- [ ] Lightsail server, staging + production deploy, backups to R2, Sentry, uptime check
- **Exit:** a user logs in to `femina.hisabsar.com` (staging) in light/dark/touch; cross-tenant tests pass.

### Phase 1 — Core POS (weeks 3–6)
- [ ] Catalog: categories, products, attributes, **variant grid editor**, photos per colour (R2 + WebP job)
- [ ] Barcodes; **label presets + label render + preview + print**
- [ ] Inventory: stock movements, stock levels, opening stock import (Excel)
- [ ] Sales: **Sell screen**, variant picker, cart, holds, discounts + PIN override, payment drawer
      (cash, static QR, credit, split), success screen, receipt (80 mm, kiosk printing), reprint COPY
- [ ] Returns and exchanges; cancel with reason
- [ ] Cash sessions, **day close with denomination counter**
- [ ] Offline: Dexie catalog cache, outbox, sync pull/push, sync badge states
- [ ] Hardware test page
- **Gate:** Femina bills on Hisabsar for one week with no lost or duplicated bills.

### Phase 2 — Back office (weeks 7–9)
- [ ] Suppliers, purchases (post to stock + supplier ledger), labels from purchase
- [ ] Customers, **credit ledger** with running balance, receive payment, statement PDF
- [ ] Supplier ledger and payments; expenses; cash book
- [ ] Stock count mode; adjustments; movement ledger UI
- [ ] Owner dashboard (phone-ready) and reports with Excel export
- **Exit:** Femina's owner closes a full week using only Hisabsar reports.

### Phase 3 — Hardening (weeks 10–11)
- [ ] Sync conflict tests (network cut mid-sale, duplicate pushes, two registers offline)
- [ ] Full Nepali UI and BS reports; Nepali digits option
- [ ] Performance budget (bundle size, query counts, Lighthouse ≥ 90 mobile)
- [ ] Security review against section 10 (ASVS L2 checklist), dependency audit, CSP check
- [ ] Restore drill; runbook; Playwright suite on laptop, tablet and phone in both themes
- [ ] 8 golden rules audit (section 12.5): list each rule, where it is met, fix gaps

### Phase 4 — Online catalog (built 2026-12-10, `docs/plans/phase-4-catalog.md`)
- [x] Public online catalog with WhatsApp deep links and share previews (Open Graph); the owner
  chooses the products, prices shown or "Ask for price", TikTok links (ADR 0018)
- The owner removed the dynamic Fonepay QR and the WhatsApp owner bot from the roadmap
  (2026-12-10). The static QR with the transaction-ID check stays.

### Phase 5 — Later
Customer AI agent · multiple outlets and transfers · IRD certification readiness · WAL-G · loyalty.

### Definition of done (every phase)
- [ ] Works on a 13-inch laptop, a 10-inch tablet in touch mode, and a phone where relevant
- [ ] Unit, API and Playwright tests pass in CI; coverage gates met
- [ ] Cross-tenant tests pass for every new endpoint; permissions added to the RBAC table
- [ ] English and Nepali strings complete; light and dark screenshots reviewed
- [ ] Deployed to staging, then production; restore drill passes
- [ ] Short user guide page for shop staff updated

---

## 17. Risks and open questions

| Risk | Mitigation |
| --- | --- |
| Offline sync loses or duplicates a bill | Idempotency keys; outbox kept until confirmed; network-cut Playwright tests |
| Tenant data leak | RLS + scoped managers + cross-tenant tests on every endpoint |
| 2 GB server runs out of memory | Memory limits, swap, CI-built images, monthly `docker stats` |
| Receipt mistaken for a VAT bill | "Not a tax invoice" on receipts; IRD-ready schema for later |
| Scope creep from the first client | Phase gates; new requests go to a backlog and are quoted |
| Single developer unavailable | Runbook, automated deploys, tested backups |
| Fonepay / WhatsApp API changes | Adapters behind interfaces; static QR always available |

**Ask the user before building:**
- Femina's current stock data format and number of variants
- Do they give credit, and how many accounts?
- Do they take stitching orders that need tracking?
- Label size and label printer model; receipt printer model
- Show prices on the online catalog, or "ask for price"?
- Barcode format: Code 128 (simpler) or internal EAN-13 range (wider scanner support)?
