# Backend guide

## What

A Django 5.2 LTS + Django REST Framework API on PostgreSQL 16 (`backend/`). Today it serves login,
"who am I" and logout for each shop, keeps shops apart in the database itself, and generates the
API schema the frontend's client is built from.

| App | Responsibility |
| --- | --- |
| `apps/core` | `BaseModel` (UUIDv7 key, timestamps, `created_by`), problem+json errors, BS dates and fiscal year, the RLS migration operation, health probes |
| `apps/tenancy` | `Tenant` (global directory), `Outlet`, `Register`; `TenantModel` + scoped manager; the middleware that picks the shop from the host |
| `apps/accounts` | `User` (email login), `Role` (permission codes), `Membership`; login/me/logout API; `HasPerm` / `IsMember`; lockout; `seed_demo` |
| `apps/audit` | Append-only `AuditLog` and `record()` |
| `apps/catalog` | Categories, sizes and colours, products, variants with barcodes, price history, photos; the catalog API |
| `apps/inventory` | Append-only stock ledger (`StockMovement`) and stock levels |
| `apps/sales` | Append-only `Sale`, `SaleLine`, `Payment`; `BillSequence` per register and fiscal year; pure `compute_bill`; `POST /sync/push`; `GET /sales`, `/sales/{id}`, `/sales/{id}/cancel` and `/sales/{id}/returns` (the Bills page; money given back is a `Refund`); Settings → Shop (`/shop`, `/shop/logo`, public `/shop/brand`), `/registers`, and `GET /sync/pull` (the counter's offline catalog, in pages) |

## Why it is built this way

- **Shops are isolated twice.**
  - In code: every per-shop query goes through `Model.objects.for_tenant(tenant)`.
  - In PostgreSQL: row-level security on every per-shop table, enabled and *forced*, with the app
    connecting as a role (`hisabsar_app`) that owns no tables and cannot bypass RLS.

  A forgotten filter returns nothing instead of another shop's data. Tests prove this as the real app
  role, and were checked to fail when the policy is weakened.
- **The shop comes from the host only** (`femina.hisabsar.com`). No request body, header or query
  string can choose it.
- **Business rules live in `services.py` (writes) and `selectors.py` (reads)**, never in views.
  Views only translate HTTP. The same rules will serve the POS API, offline sync and background
  jobs.
- **Every error is problem+json with a stable `code`.** The frontend translates codes, never server
  text, and a new code does not compile there until it is translated.
- **The schema is generated from the code.** `make schema` writes `frontend/openapi.yaml`, and CI
  fails if it is stale, so frontend and backend cannot drift apart.

## How

```bash
make db-up        # PostgreSQL 16 in Docker (127.0.0.1:5433); roles created on first start
make migrate      # as the owner role
make seed         # Femina, owner@femina.test / femina-demo-2083, sizes, colours, categories
make backend-dev  # :8000 — then `make dev` for the app against it
make backend-check  # ruff, mypy --strict, pytest (97% coverage)
make schema && make client  # after any API change
```

### Adding a per-shop model

1. Inherit `TenantModel`. Query it with `.for_tenant(tenant)`.
2. In its migration, add `EnableTenantRLS("<app>_<model>")`. The test
   `test_every_tenant_table_has_a_forced_policy` fails until you do.
3. Pass `tenant=` to `get_or_create` / `update_or_create`: they do not copy the `for_tenant()` filter
   into new rows. (RLS refuses such rows, which is how this was found.)
4. For an append-only table, also `REVOKE UPDATE, DELETE … FROM hisabsar_app` in the migration.

### Adding an endpoint

Put the logic in a service or selector. Give the view an explicit `permission_classes`
(`HasPerm("code")`, `IsMember` or, rarely, `AllowAny`); the test
`test_every_api_view_declares_its_permission` checks this. Add `extend_schema` with an
`operation_id`, then run `make schema && make client`.

## Questions

**Why a separate database role for the app?** In PostgreSQL a table owner bypasses row-level security
unless it is forced, and a superuser always bypasses it. Running as a role that owns nothing and
cannot bypass RLS means the policy really applies.

**Why does the middleware open the transaction?** `SET LOCAL app.tenant_id` lasts for one
transaction. Django's `ATOMIC_REQUESTS` transaction wraps only the view, so a setting made in
middleware would be outside it and lost. The middleware opens the transaction; the view's own
atomic block nests inside it.

**How does the login lockout work?** django-axes counts failures per email and IP. Five failures
lock that pair for 15 minutes, a success resets the count, and the response is 429
`account_locked`. The login view returns (not raises) its "wrong password" answer: raising would roll
back the request's transaction, including the record of the failure.

**Where do product photos go?** `prepare_photo` (`apps/catalog/photos.py`) checks the content is a
real JPG, PNG or WebP (never trusting the name), refuses more than 5 MB or 50 megapixels, turns it
upright, drops camera data such as GPS, and writes two WebP files through `default_storage`:
`backend/media/` on this machine, Cloudflare R2 once deployed (P5). In development Django serves
`/media/`; in production Caddy or R2 does.

**Why no 2FA?** The owner decided against it for now (ADR 0011). Revisit before the app is on the
internet.
