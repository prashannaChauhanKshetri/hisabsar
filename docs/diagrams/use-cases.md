# Use case diagram

## What it shows
What each kind of user can do. Today only the **Owner** role exists (ADR 0007), and the Owner holds
every permission code. The other roles are **planned**; the permission codes behind them already
exist (plan §10.1), so adding a role is data, not new screens.

Mermaid has no native use-case diagram type, so this is drawn as a flowchart: actors are boxes on
the left, use cases are rounded shapes inside the system boundary. The use cases are grouped by
where the work happens; a line to a group means the actor may do every use case in it, which keeps
the picture readable. The table under the diagrams gives the permission code each use case checks.

## Why it matters
Access is decided by **permission codes**, never by role names. Each use case corresponds to one or
more codes, and every API view must declare which one it needs (a test enforces this).

## 1. The Owner today (built)

```mermaid
flowchart LR
    Owner[Owner]
    Customer[Customer, on their phone]

    subgraph Hisabsar
        direction TB
        subgraph Counter[At the counter, offline too]
            UC1([Bill a sale: scan, discount, pay by cash, QR or credit; send it on WhatsApp])
            UC2([Hold and recall a bill])
            UC3([Return or exchange])
            UC4([Cancel a bill with a reason, its number typed])
            UC5([Receive credit paid back])
            UC6([Close the day: count cash, check QR])
        end
        subgraph Goods[Products and stock]
            UC7([Manage products, sizes, colours, prices; import a file])
            UC8([Print barcode labels])
            UC9([Correct and count stock])
            UC10([Record purchases, pay suppliers])
            UC18([Online catalog: choose products, prices or ask, WhatsApp, TikTok])
        end
        subgraph Money[Customers and figures]
            UC11([Customers: statements, payments, reversals, print])
            UC12([View Home: sales, what sells, credit])
            UC17([Cash book and expenses: add, reverse, Excel])
        end
        subgraph Public[Online catalog, no login]
            UC19([Browse chosen kurthas, sizes in stock; ask on WhatsApp])
        end
        subgraph Setup[Setup]
            UC13([Log in and out])
            UC14([Shop details, bills, VAT, overdue days])
            UC15([Make this device a counter])
            UC16([Display: language, BS or AD, theme, touch])
        end
    end

    %% Invisible links only lay each group out in rows of two or three.
    UC1 ~~~ UC2 ~~~ UC3
    UC4 ~~~ UC5 ~~~ UC6
    UC7 ~~~ UC8
    UC9 ~~~ UC10 ~~~ UC18
    UC11 ~~~ UC12 ~~~ UC17
    UC13 ~~~ UC14
    UC15 ~~~ UC16

    Owner --- Counter
    Owner --- Goods
    Owner --- Money
    Customer --- Public
    Owner --- Setup
```

## 2. Roles to come (planned)

```mermaid
flowchart LR
    Manager[Manager]
    Cashier[Cashier]
    Stock[Stock keeper]
    Accountant[Accountant]
    Admin[Platform admin]

    subgraph Hisabsar
        direction TB
        Counter([At the counter: bill, hold, receive credit, close the day])
        Undo([Return, exchange or cancel a bill])
        Goods([Products, labels, stock, purchases])
        Money([Customers and statements; Home])
        Reports([Reports, to Excel and A4])
        People([Users, roles, devices])
    end
    Shops([Create or suspend shops])

    Manager --- Counter & Undo & Goods & Money & Reports
    Cashier --- Counter
    Cashier -. "with a manager's PIN" .- Undo
    Stock --- Goods
    Accountant --- Money & Reports
    Admin --- Shops
```

The Owner keeps everything, including **Users, roles, devices**. **Create or suspend shops** is
outside any shop: it belongs to the people who run Hisabsar, not to a shop's staff.

## Use cases and their permission codes

"Checked" is the code the screens and the API check today. "Reserved" codes exist for the roles to
come but nothing checks them yet: while the Owner is the only role, they change nothing.

| Use case | Checked | Reserved | Status |
| --- | --- | --- | --- |
| Bill a sale | `sales.create`; on credit `sales.credit` | `sales.discount_over_limit` | built |
| Hold and recall a bill | `sales.create` | `sales.hold` | built |
| Return or exchange | `returns.create` | | built |
| Cancel a bill | `sales.cancel` | | built |
| Receive credit paid back, reverse a payment | `payments.receive` | | built |
| Close the day | `cash.close_session` | | built |
| Cash book, expenses: add one paid outside the drawer, reverse it | `cash.close_session` | | built |
| Products, prices, import | `catalog.view`, `catalog.edit`, `prices.edit`; costs `cost_price.view` | | built |
| Print barcode labels | `catalog.view` | `labels.print` | built |
| Online catalog: settings, choose products | `catalog.view`, `catalog.edit` | | built |
| Browse the online catalog (customer) | none: public, read-only, chosen products only | | built |
| Correct and count stock | `stock.adjust`, `stock.count` | | built |
| Purchases, pay suppliers | `purchases.create`, `suppliers.pay` | | built |
| Add and edit customers | `customers.manage` | | built |
| Statements, Credit on Home | `ledgers.view` | | built |
| Home | `reports.view` | | built |
| Shop settings | `settings.edit` | | built |
| Make this device a counter | `sales.create` | `devices.manage` | built |
| Reports (six, Excel, A4) | `reports.view`; stock value, purchases and cost columns `cost_price.view` | | built |
| Users and roles | | `users.manage` | planned |
| Create or suspend shops | outside the shop's codes | | planned |
