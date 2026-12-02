# Entity–relationship diagrams

## What it shows
Every table, its key fields, and how tables relate. Diagram 1 is **built** (matches the Django
models in `backend/apps`). Diagram 2 is the **planned** full schema from plan §7.2.

## Why it matters
- **Tenant isolation.** Every per-shop table has `tenant_id` and a PostgreSQL row-level security
  policy, so one shop can never read another's rows, even if application code forgets a filter.
  Global tables (`tenant`, `user`) have no `tenant_id`.
- **Money.** Every amount is an integer number of rupees (`*_npr`, ADR 0009).
- **Append-only records.** Financial tables are never updated or deleted; corrections are new rows.

**Cardinality notation (crow's foot):**

| Symbol | Meaning |
| --- | --- |
| `\|\|` | exactly one |
| `o\|` | zero or one |
| `\|{` | one or more |
| `o{` | zero or more |

## 1. Built (Phase 0b)

```mermaid
erDiagram
    TENANT ||--o{ OUTLET : "has (1–N)"
    TENANT ||--o{ REGISTER : "has (1–N)"
    OUTLET ||--o{ REGISTER : "has counters (1–N)"
    TENANT ||--o{ ROLE : "defines (1–N)"
    TENANT ||--o{ MEMBERSHIP : "grants (1–N)"
    USER ||--o{ MEMBERSHIP : "holds (1–N)"
    ROLE ||--o{ MEMBERSHIP : "given in (1–N)"
    TENANT ||--o{ AUDIT_LOG : "records (1–N)"
    USER |o--o{ AUDIT_LOG : "actor of (0..1–N)"

    TENANT {
        uuid id PK "UUIDv7"
        slug slug UK "subdomain: femina"
        string name
        string pan_vat_no
        string status "active | suspended"
        jsonb settings
    }
    OUTLET {
        uuid id PK
        uuid tenant_id FK "RLS"
        string name
        bool is_default
    }
    REGISTER {
        uuid id PK
        uuid tenant_id FK "RLS"
        uuid outlet_id FK
        string code "R1, unique per tenant"
        bool is_active
    }
    USER {
        uuid id PK
        string email UK "lower-case"
        string password "Argon2id"
        string full_name
        bool is_active
        bool is_platform_admin
    }
    ROLE {
        uuid id PK
        uuid tenant_id FK "RLS"
        string name "unique per tenant"
        text_array permissions "codes, plan 10.1"
        bool is_system
    }
    MEMBERSHIP {
        uuid id PK
        uuid tenant_id FK "RLS"
        uuid user_id FK
        uuid role_id FK
        bool is_active "one per user per shop"
    }
    AUDIT_LOG {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid actor_id FK "nullable"
        string action "login | logout | ..."
        jsonb data
        inet ip
        timestamptz created_at
    }
```

**Many-to-many:** USER ↔ TENANT is N–M through MEMBERSHIP. One person can work in several shops,
and a shop has several people, each with one role per shop.

Not shown: Django's `session` table and django-axes' login-attempt tables (both global, no
`tenant_id`).

## 2. Planned full schema (plan §7.2; key fields only)

```mermaid
erDiagram
    TENANT ||--o{ CATEGORY : has
    CATEGORY |o--o{ CATEGORY : "parent of"
    CATEGORY ||--o{ PRODUCT : groups
    PRODUCT ||--|{ VARIANT : "size x colour (1–N)"
    PRODUCT ||--o{ PRODUCT_IMAGE : "photos per colour"
    VARIANT ||--o{ PRICE_CHANGE : "price history"
    VARIANT ||--o{ STOCK_MOVEMENT : "ledger (append-only)"
    OUTLET ||--o{ STOCK_MOVEMENT : at
    VARIANT ||--o{ STOCK_LEVEL : "on hand"
    OUTLET ||--o{ STOCK_LEVEL : "on hand"
    STOCK_COUNT ||--|{ STOCK_COUNT_LINE : counts
    VARIANT ||--o{ STOCK_COUNT_LINE : counted

    REGISTER ||--o{ BILL_SEQUENCE : "one per fiscal year"
    REGISTER ||--o{ SALE : bills
    CASH_SESSION ||--o{ SALE : "taken in"
    CUSTOMER |o--o{ SALE : "buys (optional)"
    SALE ||--|{ SALE_LINE : lines
    VARIANT ||--o{ SALE_LINE : sold
    SALE |o--o{ SALE : "original of (returns)"
    SALE_LINE |o--o{ SALE_LINE : "returned by"
    SALE ||--|{ PAYMENT : "paid by (split)"
    SALE |o--o| QR_PAYMENT : "dynamic QR (0..1–0..1)"

    SUPPLIER ||--o{ PURCHASE : supplies
    PURCHASE ||--|{ PURCHASE_LINE : lines
    VARIANT ||--o{ PURCHASE_LINE : bought

    CUSTOMER ||--o{ PARTY_LEDGER_ENTRY : "udhaaro ledger"
    SUPPLIER ||--o{ PARTY_LEDGER_ENTRY : "payables ledger"

    REGISTER ||--o{ CASH_SESSION : shifts
    CASH_SESSION ||--o{ CASH_MOVEMENT : "cash in/out"
    OUTLET ||--o{ DAILY_CLOSING : "one per BS date"
    REGISTER |o--o| DEVICE : "paired device (0..1–0..1)"

    VARIANT {
        uuid id PK
        string barcode UK "unique per tenant"
        string size_value
        string colour_value
        bigint price_npr
        bigint cost_npr
    }
    STOCK_LEVEL {
        uuid outlet_id PK "with variant_id: one row per pair"
        uuid variant_id PK
        int on_hand
    }
    SALE {
        uuid id PK
        uuid client_uuid UK "idempotency, offline"
        string bill_no UK "FEM-R1-8384-000124"
        string kind "SALE | RETURN | EXCHANGE"
        string status "COMPLETED | CANCELLED"
        bigint total_npr
        timestamptz billed_at
    }
    PAYMENT {
        uuid id PK
        string method "CASH | QR_STATIC | QR_DYNAMIC | CREDIT"
        bigint amount_npr
        string reference "QR txn last 4"
    }
    PARTY_LEDGER_ENTRY {
        uuid id PK
        string entry_type "SALE_CREDIT | PAYMENT_RECEIVED | ..."
        bigint debit_npr
        bigint credit_npr
    }
```

**One-to-one cases:**
- `STOCK_LEVEL` is exactly one row per (outlet, variant) pair.
- A `REGISTER` has at most one paired `DEVICE`.
- A dynamic `QR_PAYMENT` belongs to at most one `SALE`.

**Every planned table above is per shop:** each has `tenant_id` and a row-level security policy.
