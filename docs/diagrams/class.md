# UML class diagram (backend, built)

## What it shows
The Django models in `backend/apps` and the classes around them: managers, services (writes),
selectors (reads) and permissions. Inheritance arrows show the base classes every table gets.

## Why it matters
- Every table inherits `BaseModel` (UUIDv7 key, timestamps, `created_by`).
- Every per-shop table inherits `TenantModel`: it gets a `tenant` and a manager that refuses
  unscoped queries.
- Business rules live in services and selectors, never in views (plan §5, §11). The views only
  translate HTTP.

```mermaid
classDiagram
    direction TB

    class BaseModel {
        <<abstract>>
        +UUID id  «UUIDv7»
        +datetime created_at
        +datetime updated_at
        +User created_by
    }
    class TenantModel {
        <<abstract>>
        +Tenant tenant
        +TenantScopedManager objects
    }
    class TenantScopedManager {
        +for_tenant(tenant) QuerySet
        +all_tenants() QuerySet
    }
    class Tenant {
        +slug
        +name
        +status
        +settings
    }
    class Outlet {
        +name
        +is_default
    }
    class Register {
        +code  «R1»
        +name
        +is_active
    }
    class User {
        +email
        +full_name
        +is_active
        +is_platform_admin
        +session_generation
        +set_password()
        +check_password()
        +get_session_auth_hash() «password + generation»
    }
    class Role {
        +name
        +permissions : list~str~
        +is_system
        +clean()
    }
    class Membership {
        +User user
        +Role role
        +is_active
    }
    class AuditLog {
        +User actor
        +action
        +data
        +ip
    }

    BaseModel <|-- Tenant
    BaseModel <|-- User
    BaseModel <|-- TenantModel
    TenantModel <|-- Outlet
    TenantModel <|-- Register
    TenantModel <|-- Role
    TenantModel <|-- Membership
    TenantModel <|-- AuditLog
    TenantModel ..> TenantScopedManager : uses

    Tenant "1" --> "*" Outlet
    Outlet "1" --> "*" Register
    User "1" --> "*" Membership
    Role "1" --> "*" Membership
    Tenant "1" --> "*" Membership

    class AccountsServices {
        <<module services.py>>
        +log_in(request, tenant, email, password) Membership
        +log_out(request, tenant)
        +log_out_everywhere(request, tenant)  «3A»
    }
    class AccountsSelectors {
        <<module selectors.py>>
        +active_membership(user, tenant) Membership
    }
    class AuditServices {
        <<module audit/services.py>>
        +record(tenant, actor, action, request) AuditLog
    }
    class HasPerm {
        <<DRF permission>>
        +has_permission(request, view) bool
    }
    class IsMember {
        <<DRF permission>>
        +has_permission(request, view) bool
    }
    class TenantMiddleware {
        +__call__(request) Response
    }

    AccountsServices ..> AccountsSelectors
    AccountsServices ..> AuditServices
    HasPerm ..> AccountsSelectors
    IsMember ..> AccountsSelectors
    TenantMiddleware ..> Tenant : resolves from Host
```

## Catalog and stock (Phase 1A, built)

```mermaid
classDiagram
    direction TB

    class Category {
        +name
        +name_ne
        +sort_order
    }
    class OptionValue {
        +kind  «size | colour»
        +value
        +hex
        +sort_order
    }
    class Product {
        +code  «fixed»
        +name
        +name_ne
        +fabric  «free text, may be blank»
        +description
        +show_online
        +tiktok_url
        +is_active
    }
    class Variant {
        +size
        +colour
        +barcode
        +price_npr
        +cost_npr
        +is_active
    }
    class ProductPhoto {
        +colour  «'' = all»
        +image
        +thumb
        +sort_order
    }
    class PriceChange {
        <<append-only>>
        +old_price_npr
        +new_price_npr
        +reason
    }
    class StockMovement {
        <<append-only>>
        +kind
        +qty_delta
        +reason
        +occurred_at
    }
    class StockLevel {
        +on_hand
    }
    class StockAdjustment {
        <<append-only>>
        +client_uuid  «idempotency key»
        +qty_delta
        +reason  «DAMAGED, LOST, FOUND, OTHER»
        +note
    }
    class StockCount {
        <<append-only>>
        +client_uuid  «idempotency key»
        +note
    }
    class StockCountLine {
        <<append-only>>
        +expected_qty
        +counted_qty
    }

    Category "0..1" --> "*" Product
    Product "1" --> "1..*" Variant
    Product "1" --> "0..20" ProductPhoto
    Variant "1" --> "*" PriceChange
    Variant "1" --> "*" StockMovement
    Variant "1" --> "*" StockLevel
    Variant "1" --> "*" StockAdjustment
    StockCount "1" --> "1..*" StockCountLine
    Variant "1" --> "*" StockCountLine

    class CatalogServices {
        <<module catalog/services.py>>
        +create_product(tenant, user, data) Product
        +add_variants(tenant, user, product, variants) list~Variant~
        +change_price(tenant, user, variant, new_price_npr, reason) Variant
        +update_product(tenant, product, changes) Product
        +update_variant(tenant, user, variant, ...) Variant
        +create_category(tenant, user, name) Category
        +create_option(tenant, user, kind, value) OptionValue
        +next_barcodes(tenant, count, also_taken) list~str~  «skips numbers in use»
        +plan_import(tenant, parsed) ImportPlan  «saves nothing»
        +import_products(tenant, user, parsed, data) ImportBatch  «all or nothing»
        +add_photo(tenant, user, product, upload, size, colour) ProductPhoto
        +delete_photo(tenant, photo)
    }
    class Photos {
        <<module catalog/photos.py>>
        +prepare_photo(upload, size) PreparedPhoto
    }
    class ImportFile {
        <<module catalog/import_file.py>>
        +read_file(name, data) ParsedFile  «CSV or XLSX, 5 MB, 10,000 rows»
        +template(kind) bytes
    }
    class ImportPlan {
        +rows
        +lines  «ImportLine per good row»
        +problems  «ImportProblem: row, column, code»
        +new_products
        +new_categories, new_sizes, new_colours
    }
    class ImportBatch {
        <<append-only>>
        +client_uuid  «idempotency key»
        +file_name
        +sha256
        +rows, products, variants, stock_units
    }
    class CatalogSelectors {
        <<module catalog/selectors.py>>
        +products(tenant, search, category_id) QuerySet
        +product(tenant, product_id) Product
        +variant_with_stock(tenant, variant_id) Variant
        +movements(tenant, variant_id) QuerySet
        +price_changes(tenant, variant_id) QuerySet
        +options(tenant, kind) QuerySet
        +categories(tenant) QuerySet
    }
    class InventoryServices {
        <<module inventory/services.py>>
        +record_movement(tenant, user, outlet, variant, qty_delta, kind, ...) StockMovement
        +record_movements(tenant, user, outlet, lines, kind, source, occurred_at)
        +default_outlet(tenant) Outlet
        +adjust_stock(tenant, user, data) StockAdjustment  «reason fits the direction»
        +post_count(tenant, user, client_uuid, note, lines) StockCount  «books locked»
    }
    class InventorySelectors {
        <<module inventory/selectors.py>>
        +stock(tenant, search, category_id, show) QuerySet  «on_hand, size order»
        +summary(tenant, show_cost) StockSummary
        +counts(tenant) QuerySet
        +count(tenant, count_id) StockCount
    }

    class AuditServices {
        <<module audit/services.py>>
    }

    CatalogServices ..> InventoryServices : opening stock
    CatalogServices ..> AuditServices : price.changed
    CatalogServices ..> PriceChange : writes
    CatalogServices ..> Photos : check, rotate, WebP
    CatalogServices ..> ImportFile : read_file
    CatalogServices ..> ImportPlan : plan_import
    CatalogServices ..> ImportBatch : import_products writes
    ImportBatch "0..1" --> "*" StockMovement : source of OPENING
    CatalogSelectors ..> StockLevel : sums on_hand
    InventoryServices ..> StockAdjustment : writes
    InventoryServices ..> StockCount : writes
    StockAdjustment "1" --> "1" StockMovement : source of ADJUSTMENT
    StockCount "1" --> "*" StockMovement : source of COUNT_CORRECTION
    InventorySelectors ..> StockLevel : sums on_hand
```

## Sales (Phase 1C.1, built)

```mermaid
classDiagram
    direction TB

    class Sale {
        <<append-only>>
        +client_uuid
        +bill_no
        +fiscal_year_bs
        +seq
        +vat_mode
        +subtotal_npr
        +discount_npr
        +vat_npr
        +total_npr
        +billed_at
    }
    class SaleLine {
        <<append-only>>
        +position
        +product_name
        +qty
        +unit_price_npr
        +unit_cost_npr
        +line_discount_npr
        +bill_discount_npr
        +vat_npr
        +total_npr
    }
    class SaleReturn {
        <<append-only>>
        +return_no
        +total_npr
    }
    class SaleReturnLine {
        <<append-only>>
        +qty
        +damaged
        +total_npr
    }
    class Refund {
        <<append-only>>
        +method
        +amount_npr
    }
    class Payment {
        <<append-only>>
        +method  «CASH | QR_STATIC | EXCHANGE»
        +amount_npr
        +tendered_npr
        +change_npr
    }
    class BillSequence {
        +fiscal_year_bs
        +last_seq
    }
    Sale "1" --> "1..*" SaleLine
    Sale "1" --> "1..*" Payment
    Sale "1" --> "0..*" Refund
    Sale "1" --> "0..*" SaleReturn
    SaleReturn "1" --> "1..*" SaleReturnLine
    SaleReturnLine "*" --> "1" SaleLine
    SaleLine "*" --> "1" Variant
    Register "1" --> "*" Sale
    Register "1" --> "*" BillSequence

    class Pricing {
        <<module sales/pricing.py, pure>>
        +compute_bill(lines, bill_discount, vat_mode, vat_rate_bp) BillAmounts
        +half_up(numerator, denominator) int
        +spread(amount, weights) list~int~
    }
    class SalesServices {
        <<module sales/services.py>>
        +push_sales(tenant, user, register, sales) list~PushResult~
        +record_sale(tenant, user, register, data) Sale
        +update_shop(tenant, user, changes) Tenant
        +set_shop_logo(tenant, user, upload, size) Tenant
        +remove_shop_logo(tenant, user) Tenant
    }
    class SalesSelectors {
        <<module sales/selectors.py>>
        +bill_prefix_locked(tenant) bool
        +active_registers(tenant) QuerySet~Register~
        +sync_pull(tenant, register, cursor) PullPage
    }
    SalesServices ..> Pricing : recomputes totals
    SalesServices ..> InventoryServices : record_movements(kind SALE)
```

`compute_bill` has no database access. Its cases live in `shared/bill-fixtures.json`; the POS will
run the same file in 1C.4, so the till and the server cannot disagree on a total.

## Cash day and day close (Phase 1E, built)

```mermaid
classDiagram
    direction TB

    class CashSession {
        +client_uuid
        +status  «OPEN | CLOSED»
        +opened_at
        +opening_float_npr
        +counts_from
        +closed_at
        +closed_by
        +notes
        +coins_npr
        +counted_cash_npr
        +expected_cash_npr
        +qr_npr
        +qr_merchant_npr
        +cash_reason
        +qr_reason
        +note_counts() list
    }
    class CashMovement {
        <<append-only>>
        +client_uuid
        +kind  «CASH_IN | CASH_OUT | EXPENSE»
        +amount_npr
        +note
        +occurred_at
        +what_for  «WhatFor, expenses only (2F)»
    }
    class DaySummary {
        <<dataclass>>
        +float_npr
        +cash_sales_npr
        +cash_refunds_npr
        +qr_sales_npr
        +qr_refunds_npr
        +cash_in_npr
        +cash_out_npr
        +expenses_npr
        +bills
        +late_bills
        +expected_cash_npr() int
        +qr_npr() int
    }
    class CashServices {
        <<module cashbook/services.py>>
        +push_cash(tenant, user, register, steps) list~CashResult~
        +close_day(tenant, user, day_id, close) CashSession?
    }
    class CloseIn {
        <<dataclass>>
        +notes
        +coins_npr
        +qr_merchant_npr
        +expected_cash_npr
        +qr_npr
        +cash_reason
        +qr_reason
        +counted_cash_npr() int
    }
    class Locks {
        <<module core/locks.py>>
        +hold_drawer(register_id, alone) None
    }
    class CashSelectors {
        <<module cashbook/selectors.py>>
        +open_day(tenant, register) CashSession?
        +movements(tenant, day) list~CashMovement~
        +day_summary(tenant, day) DaySummary
        +day(tenant, day_id) CashSession?
        +closed_days(tenant, register) QuerySet~CashSession~
    }
    Register "1" --> "0..*" CashSession
    CashSession "1" --> "0..*" CashMovement
    CashServices ..> CashSession : opens (OPEN step)
    CashServices ..> CashMovement : records
    CashServices ..> CloseIn : close_day
    CashServices ..> Locks : alone, to close
    SalesServices ..> Locks : shared, per bill or refund
    CashSelectors ..> DaySummary : 4 aggregate queries
    CashSelectors ..> Payment : sums CASH and QR
    CashSelectors ..> Refund : sums CASH and QR
```

## Cash book and expenses (Phase 2F, built)

```mermaid
classDiagram
    direction LR
    class Expense {
        <<only reversal fields change>>
        +client_uuid
        +spent_on
        +amount_npr
        +paid_from  «BANK | QR | OWNER»
        +what_for  «WhatFor or empty»
        +note
        +reversed_at, reversed_by, reverse_reason
    }
    class WhatFor {
        <<enumeration>>
        RENT
        ELECTRICITY
        STAFF
        TRANSPORT
        TEA
        SUPPLIES
        OTHER
    }
    class ExpenseServices {
        <<module cashbook/services.py>>
        +add_expense(tenant, user, data) Expense
        +reverse_expense(tenant, user, expense_id, reason) Expense?
    }
    class BookSelectors {
        <<module cashbook/selectors.py>>
        +cash_book(tenant, first, last) CashBook
        +book_day(tenant, day) BookDay
        +expenses(tenant, first, last) Expenses
    }
    class BookRow {
        <<dataclass>>
        +float, cash_sales, cash_refunds, credit_received_cash
        +cash_in, cash_out, expenses, expected_cash
        +counted_cash?, difference?, left?
        +cash_reason, closed_by
    }
    class Step {
        <<dataclass>>
        +at, kind, detail, what_for
        +amount_npr, running_npr
    }
    class CashExport {
        <<cashbook/exports.py>>
        +words  «reports' words + cash words»
    }
    Expense --> WhatFor
    CashMovement --> WhatFor
    ExpenseServices ..> Expense : adds, reverses
    BookSelectors ..> CashSession : one query, a subquery per figure
    BookSelectors ..> BookRow
    BookSelectors ..> Step : time order, running balance
    BookSelectors ..> SupplierPayment : listed apart
    BookSelectors ..> Expense
    BookSelectors ..> CashMovement : EXPENSE from a drawer
    CashExport --|> Export
```

## Suppliers and purchases (Phase 2C, built)

```mermaid
classDiagram
    direction TB

    class Supplier {
        +name
        +phone
        +address
        +pan_no
        +is_active
        +balance_npr
    }
    class Purchase {
        <<only status and cancel fields change>>
        +client_uuid
        +ref_no
        +billed_on
        +with_vat
        +vat_rate_bp
        +vat_in_cost
        +subtotal_npr
        +vat_npr
        +total_npr
        +paid_npr
        +status  «POSTED | CANCELLED»
        +cancel_reason
    }
    class PurchaseLine {
        <<append-only>>
        +qty
        +unit_cost_npr
        +line_total_npr
        +vat_npr
        +cost_set_npr
        +cost_before_npr
    }
    class SupplierPayment {
        <<only reverse fields change>>
        +client_uuid
        +amount_npr
        +method  «CASH | BANK | QR»
        +paid_on
        +note
        +reverse_reason
    }
    class SupplierLedgerEntry {
        <<append-only>>
        +kind  «PURCHASE | PAYMENT | PURCHASE_CANCELLED | PAYMENT_REVERSED»
        +amount_npr
        +balance_after_npr
    }
    class PurchasingServices {
        <<module purchasing/services.py>>
        +create_supplier(tenant, user, fields) Supplier
        +update_supplier(tenant, supplier_id, changes) Supplier
        +post_purchase(tenant, user, data) Purchase
        +cancel_purchase(tenant, user, purchase_id, reason) Purchase?
        +pay_supplier(tenant, user, data) SupplierPayment
        +reverse_payment(tenant, user, payment_id, reason) SupplierPayment?
    }
    class PurchasingSelectors {
        <<module purchasing/selectors.py>>
        +suppliers(tenant, show, search) QuerySet~Supplier~
        +supplier(tenant, supplier_id) Supplier?
        +ledger(tenant, supplier_id) QuerySet~SupplierLedgerEntry~
        +purchases(tenant, supplier_id, search, first_day, last_day) QuerySet~Purchase~
        +purchase(tenant, purchase_id) Purchase?
    }
    Supplier "1" --> "0..*" Purchase
    Purchase "1" --> "1..500" PurchaseLine
    PurchaseLine "0..*" --> "1" Variant
    Supplier "1" --> "0..*" SupplierPayment
    Purchase "0..1" --> "0..*" SupplierPayment : paid with the bill
    Supplier "1" --> "0..*" SupplierLedgerEntry
    PurchasingServices ..> InventoryServices : record_movements PURCHASE, CANCEL_REVERSAL
    PurchasingServices ..> Variant : sets cost_npr to the latest cost
    PurchasingServices ..> SupplierLedgerEntry : every money change, balance after
```

## Customers and credit (Phase 2D, built)

```mermaid
classDiagram
    direction TB

    class Customer {
        +name
        +phone  «digits, unique per shop»
        +address
        +note
        +is_active
        +balance_npr  «below 0 = paid ahead»
    }
    class CustomerAlias {
        +customer  «the same phone, added on another counter»
    }
    class CustomerPayment {
        <<only reverse fields change>>
        +client_uuid
        +amount_npr
        +method  «CASH | QR | BANK»
        +register  «required for cash»
        +received_at
        +note
        +reverse_reason
    }
    class CustomerLedgerEntry {
        <<append-only>>
        +kind  «CREDIT | RETURN | BILL_CANCELLED | PAYMENT | PAYMENT_REVERSED»
        +amount_npr
        +balance_after_npr
    }
    class PartiesServices {
        <<module parties/services.py>>
        +normalise_phone(raw) str
        +create_customer(tenant, user, fields, customer_id) Customer
        +update_customer(tenant, customer_id, changes) Customer
        +post_to_ledger(tenant, user, customer, kind, amount_npr, ...) CustomerLedgerEntry
        +receive_payment(tenant, user, data) CustomerPayment
        +reverse_payment(tenant, user, payment_id, reason) CustomerPayment?
        +push_customers(tenant, user, customers) list~CustomerPushResult~
    }
    class PartiesSelectors {
        <<module parties/selectors.py>>
        +customers(tenant, search, show) QuerySet~Customer~  «with overdue_npr»
        +customer(tenant, customer_id) Customer?
        +ledger(tenant, customer_id) QuerySet~CustomerLedgerEntry~
        +bills(tenant, customer_id) QuerySet~Sale~
        +credit_totals(tenant, start, end) CreditTotals
    }
    Customer "1" --> "0..*" CustomerAlias
    Customer "0..1" <-- "0..*" Sale : names
    Customer "1" --> "0..*" CustomerPayment
    Customer "1" --> "0..*" CustomerLedgerEntry
    CustomerPayment "0..*" --> "0..1" Register : cash into its drawer
    SalesServices ..> PartiesServices : CREDIT on push, RETURN, BILL_CANCELLED
    PartiesServices ..> CustomerLedgerEntry : every money change, balance after
    ReportsSelectors ..> PartiesSelectors : credit_totals for Home
    CashbookSelectors ..> CustomerPayment : credit received at Day close
```

## Reports (Phase 2A Home and 2E, built)

The `reports` app has no tables: selectors read the other apps, and `exports` writes the Excel file.
Its one write is the audit entry for each file downloaded (Phase 3A), also used by the cash book.
Every report counts with the same pieces as Home (`item_flows`, `in_stock`, `slow_levels`), so the
figures agree.

```mermaid
classDiagram
    direction LR
    class ReportsSelectors {
        <<package reports/selectors>>
        +dashboard(tenant, first, last, show_cost, show_credit) Dashboard  «home.py»
        +item_flows(tenant, start, end) dict~key, Flow~  «flows.py»
        +sales_summary(tenant, first, last, by, calendar) Table~SalesRow~  «tables.py»
        +payments(tenant, first, last, by, calendar) Table~PaymentsRow~
        +items(tenant, first, last, group, show_cost) Table~ItemsRow~
        +in_stock(tenant) QuerySet~StockLevel~  «stock.py»
        +slow_levels(tenant, since) QuerySet~StockLevel~
        +slow_movers(tenant, days, show_cost) SlowMovers
        +stock_value(tenant, group) StockValue
        +purchases(tenant, first, last) Purchases  «purchases.py»
    }
    class Flow {
        +sold_qty, sold_npr
        +back_qty, back_npr
        +net_known_npr, cost_npr, no_cost_qty
        +qty() int
        +sales_npr() int
        +profit_npr() int
    }
    class Table~Row~ {
        +rows list~Row~
        +total Row
    }
    class Export {
        <<reports/exports.py>>
        +report, tenant, first_day, last_day, by, calendar, language
        +filename() str
        +sheet(columns, rows, totals, about) bytes
    }
    class Sheet {
        <<reports/excel.py>>
        +name, title, lines, columns, rows, totals_label
    }
    ReportsSelectors ..> Sale : bills, lines, refunds, returns
    ReportsSelectors ..> StockLevel : today's stock
    ReportsSelectors ..> Purchase : supplier bills, payments
    ReportsSelectors ..> Flow : pieces and money per item
    ReportsSelectors ..> Table~Row~ : rows and the total
    Export ..> Sheet : xlsx(*sheets) with openpyxl
    class ReportsServices {
        <<module reports/services.py>>
        +record_download(request, export)
    }
    class AuditLog {
        +action report.downloaded
    }
    ReportsServices ..> Export : file, days, language
    ReportsServices ..> AuditLog : one entry per file
```
