# Phase 0b — Backend foundations

Status: **built 2026-12-02** (steps 0–7 on `main`). Approved: B1, B2, B4–B7 as recommended. **B3 changed by the owner: no
authenticator (2FA) for now**; login is email + password (ADR 0011).

Builds the backend half of Phase 0 in `docs/HISABSAR_PLAN.md` §16. The server work (Lightsail, Caddy,
Cloudflare, R2 backups, Sentry, staging deploy) is split into **Phase 0c**, which needs your accounts
and domain. Everything here runs on this Mac in Docker.

## 1. Goal and exit criterion

The React app at `http://femina.localhost:5173` logs in against the **real Django API** instead of the
mock: email and password (no 2FA for now, ADR 0011). Tenant isolation is enforced in app
code **and** in PostgreSQL row-level security. The diagrams are in `docs/diagrams/`.

**Exit:**
- `make check` passes for backend and frontend.
- Cross-tenant tests prove that shop B cannot see shop A's data, even through raw SQL as the app's
  database role.
- `make schema && make client` produces no diff against the frontend contract.
- The frontend e2e suite passes against the real API.

## 2. Decisions that need your approval

| # | Decision | Recommendation | Why |
| --- | --- | --- | --- |
| B1 | Django version | **5.2 LTS (5.2.19)**, not 6.1 | 5.2 is supported until April 2028, and 6.1 is not LTS. The plan and ChhapaKhata both use 5.2. Move to 6.2 LTS after it ships (April 2027). |
| B2 | Python | **3.13** (installed by uv; Docker `python:3.13-slim`) | As in the plan. Every dependency has wheels for it. |
| B3 | 2FA | **Decided: no 2FA for now** (owner). Password login only; the frontend's 2FA step, the `2fa/verify` endpoint and the mock's OTP are removed so the contract matches the server. | ADR 0011 records the compensating controls and when to revisit. |
| B4 | Error format | **Our own small DRF exception handler** emitting the problem+json codes already in `openapi.yaml` | ChhapaKhata uses drf-standardized-errors, but its output shape differs from our contract. About 60 lines and fully tested. |
| B5 | Background jobs (Procrastinate) | **Add when the first job exists** (Phase 1 photo resizing) | Nothing in Phase 0b needs a queue. A worker container that does nothing costs 200 MB of the server's 2 GB. |
| B6 | BS dates on the server | **`nepali-datetime`** (as ChhapaKhata), checked against the same date fixtures as the frontend | The two sides must never disagree on a date or fiscal year. A shared fixture file is tested in both Vitest and pytest. |
| B7 | Dev setup | **Postgres in Docker; Django runs from `uv`** on the Mac; Vite proxies `/api` to Django and keeps the `femina.localhost` Host header | Fast reloads, and the subdomain tenant logic is exercised for real. `make dev-docker` runs the full stack in containers when needed. |

Rules from the plan that apply unchanged:
- UUIDv7 keys.
- Money as integer NPR (ADR 0009).
- Business logic in `services.py` / `selectors.py`.
- `HasPerm` on every view, with a test that fails if any view lacks one.
- Argon2 passwords.
- django-axes lockout after 5 failures.
- Session cookie with CSRF.
- Append-only audit log.

## 3. Steps (one branch each; every step: ruff, mypy, pytest, and the frontend e2e at the end)

0. **`feat/password-only-login`** (frontend, ADR 0011): remove the 2FA step from the contract, the
   mock and the login screen; login goes straight to the app.
1. **`chore/backend-scaffold`:**
   - uv project, Django `config/` with `base/dev/test/prod` settings from environment variables.
   - Ruff, mypy (django-stubs), pytest-django.
   - `docker-compose.dev.yml` with PostgreSQL 16 (`pg_trgm`, `citext`).
   - Makefile targets (`backend-dev`, `migrate`, `seed`, `schema`).
2. **`feat/core`:**
   - `BaseModel` (UUIDv7, `created_at`, `updated_at`, `created_by`).
   - problem+json handler, cursor pagination.
   - `format_npr` and BS-date helpers, tested on the same fixtures as the frontend.
3. **`feat/tenancy-rls`:**
   - `Tenant`, `Outlet` and `Register` models.
   - `TenantModel` + `TenantScopedManager`.
   - `TenantMiddleware`: tenant from the Host header only; `SET LOCAL app.tenant_id` inside each request's transaction.
   - Two database roles: `hisabsar_owner` for migrations, `hisabsar_app` for runtime, not the table owner.
   - A migration helper that adds the RLS policy to every tenant table, and a test that fails if any tenant table lacks one.
4. **`feat/accounts`:**
   - `User` (email login, Argon2) and `Membership`.
   - `Role` with the permission codes from plan §10.1; only the Owner role is seeded (ADR 0007).
   - django-axes (lockout after 5 failures). No django-otp for now (ADR 0011).
   - `AuditLog` (append-only) recording logins and logouts.
   - `manage.py seed_demo femina`.
5. **`feat/auth-api`:**
   - The endpoints from `openapi.yaml` (login, me, logout).
   - `HasPerm`, plus the test that every view declares a permission.
   - Cross-tenant tests and query-count tests.
   - `make schema` exports the schema to the frontend; Orval regenerates with no unexpected diff.
   - Frontend: a `VITE_API_MOCK=off` switch to use the real API in dev.
   - e2e against the real API.
6. **`docs/diagrams`:** Mermaid files that GitHub renders (§4).
7. **`ci/backend`:**
   - GitHub Actions job with a Postgres service.
   - ruff, mypy, pytest with coverage (85% on services and selectors), `makemigrations --check`.
   - A schema-diff check and pip-audit.

## 4. Diagrams (`docs/diagrams/`, your request)

Every diagram has a short "what it shows / why it matters" note. Parts that are designed but not built
yet are marked **planned**, so the diagrams never claim more than the code does.

| File | Contents |
| --- | --- |
| `er.md` | Full ER from plan §7 with keys and cardinalities (1–1, 1–N, N–1, N–M). Built tables marked, tenant scoping shown |
| `class.md` | UML class diagram: models, services, selectors |
| `dfd.md` | DFD level 0 (context) and level 1 (POS, offline sync, back office, reports) |
| `use-cases.md` | Owner now; Cashier, Manager, Stock keeper, Accountant, Platform admin planned |
| `activity.md` | Login, checkout, return/exchange, day close, offline sync, purchase posting |
| `sequence.md` | Login (password, lockout), offline sale → sync push, bill numbering per register |
| `state.md` | Bill, cash session, stock count, purchase |
| `architecture.md` | Component diagram (frontend modules, Django apps) and deployment diagram (Lightsail, Caddy, Postgres, R2) |

## 5. Risks

| Risk | Mitigation |
| --- | --- |
| RLS forgotten on a new table | Migration helper plus a test that lists every tenant table and fails if one lacks a policy |
| App connects as the table owner and silently bypasses RLS | Separate `hisabsar_app` role; a test checks that the runtime role is not the owner and that `FORCE ROW LEVEL SECURITY` is on |
| Frontend and backend disagree on a BS date | One fixture file, tested in both test suites |
| Contract drift between `openapi.yaml` and Django | `make schema` becomes the source of truth; CI fails on diff |
| Docker engine not running on this Mac | `docker info` currently returns nothing. Start Docker Desktop before step 1 |

## 6. Needed before Phase 0c (server), not now

Do you own `hisabsar.com`, and is it on Cloudflare? I'll also need AWS Lightsail access (or ChhapaKhata's
server details) and a Cloudflare R2 bucket for backups. Phase 1 questions (stock format, printers,
barcode type) remain in `docs/questions.md`.
