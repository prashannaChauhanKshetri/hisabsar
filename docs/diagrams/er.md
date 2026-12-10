# Entity–relationship diagrams

## What it shows
Every table, its key fields, and how tables relate. Diagrams 1 to 1f are **built** (they
match the Django models in `backend/apps`). Diagram 2 is the **planned** full schema from plan §7.2.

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
        jsonb settings "vat_mode, vat_rate_bp, bill_prefix, bill_footer"
        string logo "storage name of a 400 px WebP; '' = initials"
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
        int session_generation "raised by log out all devices (3A)"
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

## 1b. Built (Phase 1A: catalog and stock; 2B: corrections and counts)

```mermaid
erDiagram
    TENANT ||--o{ CATEGORY : "has (1–N)"
    TENANT ||--o{ OPTION_VALUE : "sizes and colours (1–N)"
    TENANT ||--o{ PRODUCT : "sells (1–N)"
    TENANT ||--|| BARCODE_SEQUENCE : "one counter (1–1)"
    CATEGORY |o--o{ PRODUCT : "groups (0..1–N)"
    CATEGORY |o--o{ CATEGORY : "parent of (0..1–N)"
    PRODUCT ||--|{ VARIANT : "size x colour (1–N, at least one)"
    PRODUCT ||--o{ PRODUCT_PHOTO : "photos (0–N, at most 20)"
    VARIANT ||--o{ PRICE_CHANGE : "price history (append-only)"
    VARIANT ||--o{ STOCK_MOVEMENT : "ledger (append-only)"
    VARIANT ||--o{ STOCK_LEVEL : "on hand per outlet"
    OUTLET ||--o{ STOCK_LEVEL : "holds"
    OUTLET ||--o{ STOCK_MOVEMENT : "where it happened"
    USER |o--o{ PRICE_CHANGE : "changed by (0..1–N)"
    TENANT ||--o{ IMPORT_BATCH : "product files imported (1G)"
    IMPORT_BATCH |o--o{ STOCK_MOVEMENT : "source of its OPENING movements"
    USER ||--o{ IMPORT_BATCH : "imported by (created_by)"
    VARIANT ||--o{ STOCK_ADJUSTMENT : "corrected by hand (0–N)"
    STOCK_ADJUSTMENT ||--|| STOCK_MOVEMENT : "one ADJUSTMENT movement (source)"
    STOCK_COUNT ||--|{ STOCK_COUNT_LINE : "items counted (1–N)"
    VARIANT ||--o{ STOCK_COUNT_LINE : "counted (0–N, once per count)"
    STOCK_COUNT ||--o{ STOCK_MOVEMENT : "COUNT_CORRECTION for each item that differed (0–N)"
    USER ||--o{ STOCK_ADJUSTMENT : "made by (created_by)"
    USER ||--o{ STOCK_COUNT : "posted by (created_by)"

    CATEGORY {
        uuid id PK
        uuid tenant_id FK "RLS"
        string name "unique per tenant"
        uuid parent_id FK "nullable"
    }
    OPTION_VALUE {
        uuid id PK
        uuid tenant_id FK "RLS"
        string kind "size | colour"
        string value "unique per tenant and kind"
        string hex "colour swatch"
        int sort_order "the shop's order: S, M, L"
    }
    PRODUCT {
        uuid id PK
        uuid tenant_id FK "RLS"
        string code UK "design code, unique per tenant, fixed"
        string name
        string name_ne
        string fabric "e.g. Cotton; '' = not set"
        text description "shown on the online catalog"
        bool show_online "chosen for the online catalog"
        string tiktok_url "https TikTok video; '' = none"
        uuid category_id FK "nullable"
        bool is_active "soft delete"
    }
    VARIANT {
        uuid id PK
        uuid tenant_id FK "RLS"
        uuid product_id FK
        string size "text, '' = none"
        string colour "text, '' = none"
        string barcode UK "8 digits, Code 128"
        bigint price_npr "whole rupees, >= 0"
        bigint cost_npr "nullable, >= 0"
        bool is_active
    }
    PRICE_CHANGE {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid variant_id FK
        bigint old_price_npr
        bigint new_price_npr
        string reason
        uuid created_by FK
    }
    STOCK_MOVEMENT {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid variant_id FK
        uuid outlet_id FK
        int qty_delta "+ in, - out, never 0"
        string kind "OPENING | SALE | RETURN | ..."
        string reason "required for ADJUSTMENT"
        string source_type "e.g. catalog.importbatch, sales.sale"
        string source_id
        timestamptz occurred_at
    }
    IMPORT_BATCH {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid client_uuid UK "idempotency key, unique per tenant"
        string file_name
        string sha256 "of the file"
        int rows
        int products "new products"
        int variants "new sizes and colours"
        int stock_units "opening stock, in pieces"
        uuid created_by FK
    }
    STOCK_LEVEL {
        uuid id PK
        uuid tenant_id FK "RLS"
        uuid outlet_id FK "unique with variant_id"
        uuid variant_id FK
        int on_hand "sum of the ledger, may be negative"
    }
    PRODUCT_PHOTO {
        uuid id PK
        uuid tenant_id FK "RLS"
        uuid product_id FK
        string colour "'' = all colours"
        string image "storage name, WebP up to 1600 px"
        string thumb "storage name, WebP 400 px"
        int sort_order
    }
    BARCODE_SEQUENCE {
        uuid id PK
        uuid tenant_id FK "RLS, one row per shop"
        bigint last_value "locked while taking barcodes"
    }
    STOCK_ADJUSTMENT {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid client_uuid UK "idempotency key, unique per tenant"
        uuid variant_id FK
        int qty_delta "never 0; DAMAGED and LOST < 0, FOUND > 0"
        string reason "DAMAGED | LOST | FOUND | OTHER"
        string note "required for OTHER"
        uuid created_by FK
    }
    STOCK_COUNT {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid client_uuid UK "idempotency key, unique per tenant"
        string note "e.g. Front shelf"
        uuid created_by FK
        timestamptz created_at "posted at"
    }
    STOCK_COUNT_LINE {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid count_id FK "unique with variant_id"
        uuid variant_id FK
        int expected_qty "the books when posted"
        int counted_qty ">= 0"
    }
```

**Corrections and counts (2B)** never change a stock movement: they add new ones. An adjustment
writes one `ADJUSTMENT` movement; a count writes one `COUNT_CORRECTION` per item whose count
differed from the books (counted − expected), and keeps every line, so a count that matched is still
on record. The app's database role may not `UPDATE` or `DELETE` these three tables.

**Why sizes and colours are text on the variant:** a bill must show what was sold even if the shop
later renames an option. `OPTION_VALUE` only lists choices and their order.

**Every price change** also writes a `price.changed` entry in `AUDIT_LOG`.

## 1c. Built (Phase 1C.1: sales)

```mermaid
erDiagram
    TENANT ||--o{ SALE : "bills (1–N)"
    OUTLET ||--o{ SALE : "sold at"
    REGISTER ||--o{ SALE : "numbered by"
    REGISTER ||--o{ BILL_SEQUENCE : "one per fiscal year"
    SALE ||--|{ SALE_LINE : "items (1–N, at least one)"
    SALE ||--|{ PAYMENT : "paid by (1–N, one per method)"
    SALE ||--o{ REFUND : "given back (one per method)"
    SALE ||--o{ SALE_RETURN : "items brought back"
    SALE_RETURN ||--|{ SALE_RETURN_LINE : "items (1–N)"
    SALE_RETURN ||--o{ REFUND : "given back"
    SALE_LINE ||--o{ SALE_RETURN_LINE : "never more than sold"
    VARIANT ||--o{ SALE_LINE : "sold as"
    SALE ||--o{ STOCK_MOVEMENT : "kind SALE, one per line"

    SALE {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid outlet_id FK
        uuid register_id FK
        uuid client_uuid UK "made by the device; idempotency key"
        string bill_no UK "FEM-R1-8384-000125"
        string printed_bill_no "first printed number, if it was taken"
        string fiscal_year_bs "8384 = 2083/84"
        int seq "unique with register and fiscal year"
        string kind "SALE (returns: ADR 0014)"
        string status "COMPLETED | CANCELLED"
        timestamptz cancelled_at "nullable"
        uuid cancelled_by_id FK "nullable"
        string cancel_reason "required when cancelled"
        string vat_mode "none | included | added"
        int vat_rate_bp "1300 = 13%"
        bigint subtotal_npr
        bigint discount_npr
        bigint vat_npr
        bigint total_npr "recomputed by the server"
        timestamptz billed_at "device time, as printed"
    }
    SALE_LINE {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid sale_id FK
        uuid variant_id FK
        int position "unique with sale_id"
        string product_name "copied: the bill never changes"
        string product_name_ne
        string product_code
        string size
        string colour
        int qty "at least 1"
        bigint unit_price_npr
        bigint unit_cost_npr "nullable; for profit"
        bigint line_discount_npr
        bigint bill_discount_npr "this line's share"
        bigint vat_npr
        bigint total_npr
    }
    PAYMENT {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid sale_id FK
        string method "CASH | QR_STATIC | EXCHANGE | CREDIT; unique with sale_id"
        bigint amount_npr
        bigint tendered_npr "cash handed over"
        bigint change_npr
    }
    SALE_RETURN {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid sale_id FK
        uuid client_uuid UK "idempotency key"
        string return_no UK "FEM-R1-8384-R000001"
        bigint vat_npr
        bigint total_npr "what the customer had paid"
    }
    SALE_RETURN_LINE {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid sale_return_id FK
        uuid sale_line_id FK "unique with sale_return_id"
        int qty
        bool damaged "true: not back in stock"
        bigint vat_npr
        bigint total_npr
    }
    REFUND {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid sale_id FK
        uuid sale_return_id FK "empty: the bill was cancelled"
        string method "CASH | QR_STATIC | EXCHANGE | CREDIT; unique with sale_id"
        bigint amount_npr
        timestamptz created_at "the day the money went back"
    }
    BILL_SEQUENCE {
        uuid id PK
        uuid tenant_id FK "RLS"
        uuid register_id FK "unique with fiscal_year_bs"
        string fiscal_year_bs
        int last_seq "highest number received"
    }
```

**Why lines copy the name, code, size and colour:** a bill reprinted next year must read exactly as
it did at the counter, even after the product is renamed.

**Bill numbers are made on the device**, so it can bill offline. The server checks the number has
the expected shape and refuses a second bill with the same number. `BILL_SEQUENCE` remembers the
highest number received per register and fiscal year.

## 1d. Built (Phase 1E: cash day and day close)

```mermaid
erDiagram
    TENANT ||--o{ CASH_SESSION : "days (1–N)"
    REGISTER ||--o{ CASH_SESSION : "at most one OPEN at a time"
    CASH_SESSION ||--o{ CASH_MOVEMENT : "cash in, cash out, expenses"
    USER ||--o{ CASH_SESSION : "opened by (created_by)"
    USER ||--o{ CASH_MOVEMENT : "recorded by"
    USER |o--o{ CASH_SESSION : "closed by"

    CASH_SESSION {
        uuid id PK
        uuid tenant_id FK "RLS; never deleted"
        uuid register_id FK "one OPEN per register (partial unique)"
        uuid client_uuid UK "made by the device; idempotency key"
        string status "OPEN | CLOSED"
        timestamptz opened_at
        uuid created_by_id FK "who opened it"
        bigint opening_float_npr "at least 0"
        timestamptz counts_from "previous day's close, or Nepal midnight"
        timestamptz closed_at "server clock; nullable"
        uuid closed_by_id FK "signs the close; nullable"
        jsonb notes "how many of each note: 1000 … 5"
        bigint coins_npr "nullable"
        bigint counted_cash_npr "notes and coins; nullable"
        bigint expected_cash_npr "kept at closing; nullable"
        bigint qr_npr "QR in Hisabsar at closing; nullable"
        bigint qr_merchant_npr "typed from the merchant app; nullable"
        string cash_reason "required when counted ≠ expected"
        string qr_reason "required when QR totals differ"
    }
    CASH_MOVEMENT {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid session_id FK
        uuid client_uuid UK "idempotency key"
        string kind "CASH_IN | CASH_OUT | EXPENSE"
        bigint amount_npr "more than 0"
        string note "required"
        timestamptz occurred_at "device time"
        uuid created_by_id FK
    }
```

**A day's bills are not linked to it.** They are counted by the server's `created_at` between the day's
`counts_from` and its close, so a bill that arrives after its day closed is counted in the next one.

**Closing** keeps the count and what was expected at that moment; after that a database trigger refuses
any change to the day. Bills, cancels and returns hold a shared lock on their counter while they are
saved, and closing holds it alone, so each is wholly before the close or wholly after it.

**Expected cash** = float + CASH payments − CASH refunds + cash in − cash out − expenses. Exchange payments
and refunds are not money and are left out (ADR 0015).

## 1e. Built (Phase 2C: suppliers and purchases)

```mermaid
erDiagram
    TENANT ||--o{ SUPPLIER : "buys from (0–N)"
    SUPPLIER ||--o{ PURCHASE : "bills (0–N)"
    OUTLET ||--o{ PURCHASE : "received at"
    PURCHASE ||--|{ PURCHASE_LINE : "lines (1–500)"
    VARIANT ||--o{ PURCHASE_LINE : "bought (once per purchase)"
    SUPPLIER ||--o{ SUPPLIER_PAYMENT : "paid (0–N)"
    PURCHASE |o--o{ SUPPLIER_PAYMENT : "paid with the bill"
    SUPPLIER ||--o{ SUPPLIER_LEDGER_ENTRY : "statement (append-only)"
    PURCHASE |o--o{ SUPPLIER_LEDGER_ENTRY : "PURCHASE, PURCHASE_CANCELLED"
    SUPPLIER_PAYMENT |o--o{ SUPPLIER_LEDGER_ENTRY : "PAYMENT, PAYMENT_REVERSED"
    PURCHASE ||--o{ STOCK_MOVEMENT : "source of PURCHASE and CANCEL_REVERSAL (one per line)"

    SUPPLIER {
        uuid id PK
        uuid tenant_id FK "RLS; never deleted"
        string name UK "unique per shop, case ignored"
        string phone
        string address
        string pan_no "nine digits, or empty"
        bool is_active "inactive: no new purchases"
        bigint balance_npr "what the shop owes; below 0 = owes the shop"
    }
    PURCHASE {
        uuid id PK
        uuid tenant_id FK "RLS; only status and cancel fields can change"
        uuid client_uuid UK "made by the device; idempotency key"
        uuid outlet_id FK
        uuid supplier_id FK
        string ref_no "supplier's bill number; unique per supplier while POSTED"
        date billed_on
        bool with_vat
        int vat_rate_bp "1300 = 13 %; 0 without VAT"
        bool vat_in_cost "the shop setting when entered (Q5)"
        bigint subtotal_npr "before VAT"
        bigint vat_npr "sum of per-line VAT"
        bigint total_npr "= subtotal + VAT (check)"
        bigint paid_npr "0 to total (check)"
        string note
        string status "POSTED | CANCELLED"
        timestamptz cancelled_at
        uuid cancelled_by_id FK
        string cancel_reason "required to cancel"
    }
    PURCHASE_LINE {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid purchase_id FK
        uuid variant_id FK "unique with purchase"
        int qty "1 to 10,000"
        bigint unit_cost_npr "before VAT"
        bigint line_total_npr "qty x unit cost"
        bigint vat_npr "half up per line"
        bigint cost_set_npr "the cost it gave the item"
        bigint cost_before_npr "nullable; restored on cancel"
    }
    SUPPLIER_PAYMENT {
        uuid id PK
        uuid tenant_id FK "RLS; only reverse fields can change"
        uuid client_uuid UK "idempotency key"
        uuid supplier_id FK
        uuid purchase_id FK "nullable: paid with that bill"
        bigint amount_npr "more than 0"
        string method "CASH | BANK | QR"
        date paid_on
        string note "e.g. cheque number"
        timestamptz reversed_at
        uuid reversed_by_id FK
        string reverse_reason
    }
    SUPPLIER_LEDGER_ENTRY {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid supplier_id FK
        string kind "PURCHASE | PAYMENT | PURCHASE_CANCELLED | PAYMENT_REVERSED"
        bigint amount_npr "+ owed more, - owed less; never 0"
        bigint balance_after_npr "the supplier's balance after this entry"
        uuid purchase_id FK "nullable"
        uuid payment_id FK "nullable"
    }
```

**The balance is kept twice on purpose.** `supplier.balance_npr` is what the lists show without adding
up the ledger; each ledger entry keeps `balance_after_npr`, so the statement reads like a bank
passbook. Both change in one transaction with the supplier row locked, so they cannot disagree.

**Supplier payments never touch the drawer** (Q9). If the notes came from the drawer, the owner
records a cash out on Cash, as for any other money taken out.

## 1f. Built (Phase 2D: customers and credit)

```mermaid
erDiagram
    TENANT ||--o{ CUSTOMER : "sells to (0–N)"
    CUSTOMER |o--o{ SALE : "named on (0–N); a CREDIT payment needs one"
    CUSTOMER ||--o{ CUSTOMER_ALIAS : "other ids from counters (0–N)"
    CUSTOMER ||--o{ CUSTOMER_PAYMENT : "pays back (0–N)"
    REGISTER |o--o{ CUSTOMER_PAYMENT : "received at (required for cash)"
    CUSTOMER ||--o{ CUSTOMER_LEDGER_ENTRY : "statement (append-only)"
    SALE |o--o{ CUSTOMER_LEDGER_ENTRY : "CREDIT, BILL_CANCELLED"
    SALE_RETURN |o--o{ CUSTOMER_LEDGER_ENTRY : "RETURN"
    CUSTOMER_PAYMENT |o--o{ CUSTOMER_LEDGER_ENTRY : "PAYMENT, PAYMENT_REVERSED"

    CUSTOMER {
        uuid id PK "may be chosen by the counter, offline"
        uuid tenant_id FK "RLS; never deleted"
        string name
        string phone UK "digits only, unique per shop"
        string address
        string note
        bool is_active
        bigint balance_npr "what they owe; below 0 = paid ahead"
        timestamptz updated_at "so the counter pulls the new balance"
    }
    CUSTOMER_ALIAS {
        uuid id PK "the id a second counter made for the same phone"
        uuid tenant_id FK "RLS"
        uuid customer_id FK "the customer it stands for"
    }
    CUSTOMER_PAYMENT {
        uuid id PK
        uuid tenant_id FK "RLS; only reverse fields can change"
        uuid client_uuid UK "made by the device; idempotency key"
        uuid customer_id FK
        bigint amount_npr "more than 0; never more than owed"
        string method "CASH | QR | BANK"
        uuid register_id FK "nullable; required for CASH (check)"
        timestamptz received_at "on the device's clock"
        string note
        timestamptz reversed_at
        uuid reversed_by_id FK
        string reverse_reason
    }
    CUSTOMER_LEDGER_ENTRY {
        uuid id PK
        uuid tenant_id FK "RLS, append-only"
        uuid customer_id FK
        string kind "CREDIT | RETURN | BILL_CANCELLED | PAYMENT | PAYMENT_REVERSED"
        bigint amount_npr "+ owes more, - owes less; never 0 (check)"
        bigint balance_after_npr "the customer's balance after this entry"
        uuid sale_id FK "nullable"
        uuid sale_return_id FK "nullable"
        uuid payment_id FK "nullable"
    }
```

**Credit is a payment on the bill.** A bill's payments still add up to its total; the `CREDIT` part
is what the customer owes for it, and the same amount goes on their statement. **Overdue** is not
stored: it is what they owe less the credit of the last *N* days (the shop's setting), worked out
when read.

**Cash paid back goes into a drawer** (Q8): it names the counter, and that counter's Day close shows
it as *Credit received*. QR goes into the day's QR check; bank into neither.

## 1g. Built (Phase 2F: cash book and expenses)

```mermaid
erDiagram
    TENANT ||--o{ EXPENSE : "paid outside the drawer (0–N)"
    USER ||--o{ EXPENSE : "entered by (created_by)"
    USER |o--o{ EXPENSE : "reversed by"
    CASH_SESSION ||--o{ CASH_MOVEMENT : "an EXPENSE from the drawer"

    EXPENSE {
        uuid id PK
        uuid tenant_id FK "RLS; only reverse fields can change"
        uuid client_uuid UK "made by the device; idempotency key"
        date spent_on "Nepal day it was paid; not after today"
        bigint amount_npr "more than 0"
        string paid_from "BANK | QR | OWNER"
        string what_for "RENT | ELECTRICITY | STAFF | TRANSPORT | TEA | SUPPLIES | OTHER, or empty"
        string note
        timestamptz reversed_at "nullable"
        uuid reversed_by_id FK "nullable; set with a reason (check)"
        string reverse_reason
    }
    CASH_MOVEMENT {
        string what_for "new: EXPENSE only (check); empty = not grouped"
    }
```

**Two kinds of expense, one list.** One paid from a drawer is a `CASH_MOVEMENT` of kind `EXPENSE`
and counts at that day's close; one paid by bank, QR or from the owner's pocket is an `EXPENSE` and
never touches a drawer (Q20). The Expenses tab and its Excel file list both.

**The cash book has no table of its own.** Each row is a `CASH_SESSION` with its figures summed from
payments, refunds, credit received and cash movements over the day's window, as Day close sums them.
*Left the drawer at close* is the count less the opening float of the counter's next day, found as
the day whose `counts_from` is this day's `closed_at` (Q19).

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

    CUSTOMER ||--o{ PARTY_LEDGER_ENTRY : "credit ledger"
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
