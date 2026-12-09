"""Permission codes (plan §10.1). Codes are fixed in code; roles (per shop) choose from them.

The UI and every view check codes, never role names (ADR 0007), so new roles need no code changes.
"""

SALES_CREATE = "sales.create"
SALES_HOLD = "sales.hold"
SALES_DISCOUNT_OVER_LIMIT = "sales.discount_over_limit"
SALES_CANCEL = "sales.cancel"
RETURNS_CREATE = "returns.create"
CATALOG_VIEW = "catalog.view"
CATALOG_EDIT = "catalog.edit"
PRICES_EDIT = "prices.edit"
COST_PRICE_VIEW = "cost_price.view"
STOCK_ADJUST = "stock.adjust"
STOCK_COUNT = "stock.count"
LABELS_PRINT = "labels.print"
PURCHASES_CREATE = "purchases.create"
SUPPLIERS_PAY = "suppliers.pay"
CUSTOMERS_MANAGE = "customers.manage"
SALES_CREDIT = "sales.credit"
PAYMENTS_RECEIVE = "payments.receive"
LEDGERS_VIEW = "ledgers.view"
REPORTS_VIEW = "reports.view"
CASH_CLOSE_SESSION = "cash.close_session"
USERS_MANAGE = "users.manage"
SETTINGS_EDIT = "settings.edit"
DEVICES_MANAGE = "devices.manage"

ALL: tuple[str, ...] = (
    SALES_CREATE, SALES_HOLD, SALES_DISCOUNT_OVER_LIMIT, SALES_CANCEL, RETURNS_CREATE,
    CATALOG_VIEW, CATALOG_EDIT, PRICES_EDIT, COST_PRICE_VIEW, STOCK_ADJUST, STOCK_COUNT,
    LABELS_PRINT, PURCHASES_CREATE, SUPPLIERS_PAY, CUSTOMERS_MANAGE, SALES_CREDIT,
    PAYMENTS_RECEIVE, LEDGERS_VIEW, REPORTS_VIEW,
    CASH_CLOSE_SESSION, USERS_MANAGE, SETTINGS_EDIT, DEVICES_MANAGE,
)  # fmt: skip

# The Owner holds every permission (plan §10.1). Other roles arrive later (ADR 0007).
OWNER = ALL
