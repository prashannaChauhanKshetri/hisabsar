# Data flow diagrams

## What it shows
Where data comes from, which process handles it, and where it is stored.

| Shape | Meaning |
| --- | --- |
| Rectangle | External entity (a person or another system) |
| Rounded box | Process |
| Cylinder | Data store |

Level 0 is the whole system as one process; level 1 splits it into the main processes. Built: login,
shops, the audit log, billing at the counter, sync, posting sales and the day close (Phase 1), and the
owner's Home figures (2A), stock corrections and counts (2B), suppliers and purchases (2C), and
customers with credit (2D). The full reports (2E) and the cash book (2F) are **planned** (plan §8).
The owner chose to keep customer credit and supplier credit (2026-12-08).

## Why it matters
It shows the two rules that protect the shop's money:
- **The counter never waits for the network.** Bills go to a local outbox first and sync later.
- **The server is the source of truth.** It recomputes totals and owns stock and ledgers.

## Level 0 — context

```mermaid
flowchart LR
    Owner[Owner / staff]
    Customer[Customer]
    Fonepay[Fonepay / bank]
    WhatsApp[WhatsApp]
    Visitor[Online catalog visitor]

    System((Hisabsar))

    Owner -- "login, products, prices, purchases, day close" --> System
    System -- "bills, stock, ledgers, reports" --> Owner
    Customer -- "pays: cash / QR / credit" --> System
    System -- "printed bill" --> Customer
    System -. "QR request (planned)" .-> Fonepay
    Fonepay -. "payment confirmation (planned)" .-> System
    System -. "reminders, owner bot (planned)" .-> WhatsApp
    Visitor -. "browses products (planned)" .-> System
```

## Level 1 — main processes

```mermaid
flowchart TB
    Staff[Owner / staff]
    Counter[Counter device]

    P1(1. Authenticate<br/>built)
    P2(2. Resolve shop from host<br/>built)
    P3(3. Bill at counter<br/>built, offline-first)
    P4(4. Sync outbox<br/>built)
    P5(5. Post sale: stock, cash<br/>built)
    P6(6. Catalog, import<br/>built)
    P9(9. Purchases, supplier payments<br/>built)
    P7(7. Day close; Home; reports<br/>day close and Home built; reports planned)
    P8(8. Stock: corrections, counts<br/>built)
    P10(10. Customers, credit, payments back<br/>built, offline at the counter)

    D1[(D1 Users, roles, memberships)]
    D2[(D2 Shops: tenant, outlet, register)]
    D3[(D3 Audit log, append-only)]
    D4[(D4 Device: catalog cache + outbox, IndexedDB)]
    D5[(D5 Sales, payments)]
    D6[(D6 Stock movements and levels)]
    D7[(D7 Supplier and customer ledgers built; cash book planned)]
    D10[(D10 Customers, aliases, customer payments)]
    D9[(D9 Suppliers, purchases, supplier payments)]
    D8[(D8 Catalog: products, variants, prices)]

    Staff -- "email, password" --> P1
    P1 -- "check password, membership" --> D1
    P1 -- "login / logout event" --> D3
    P2 -- "slug from Host header" --> D2
    P2 -- "app.tenant_id for row-level security" --> P1

    Staff -- "scan, discount, payment" --> P3
    D8 -- "catalog copy, pulled every 60 s" --> D4
    P3 -- "bill + client_uuid" --> D4
    Counter --- D4
    D4 -- "pending bills, with idempotency keys" --> P4
    P4 --> P5
    P5 -- "sale, lines, payments" --> D5
    P5 -- "SALE movements" --> D6
    Staff -- "products, import file" --> P6
    P6 --> D8
    P6 -- "OPENING movements (import)" --> D6
    Staff -- "supplier bill: items, pieces, cost, VAT, paid; payments" --> P9
    P9 -- "purchase, lines, payments; cancels and reversals" --> D9
    P9 -- "PURCHASE and CANCEL_REVERSAL movements" --> D6
    P9 -- "latest cost (and its restore on cancel)" --> D8
    P9 -- "PURCHASE, PAYMENT and reversing entries; balance after" --> D7
    P9 -- "what is owed, statement, purchases" --> Staff
    D5 --> P7
    D6 --> P7
    D7 --> P7
    D8 --> P7
    P7 -- "Home: sales, what sells, low stock, profit; day close summary" --> Staff
    Staff -- "reason and pieces; counted pieces" --> P8
    D6 -- "on hand, the books when counting" --> P8
    P8 -- "ADJUSTMENT and COUNT_CORRECTION movements, the count and its lines" --> D6
    P8 -- "stock list, history with balance, past counts" --> Staff
    Staff -- "customer name and phone; credit at checkout; payment back" --> P10
    D10 -- "customers with balances, pulled to the counter" --> D4
    D4 -- "new customers ahead of bills; payments received offline" --> P10
    P10 -- "customers, aliases, payments, reversals" --> D10
    P10 -- "CREDIT, RETURN, BILL_CANCELLED, PAYMENT, PAYMENT_REVERSED; balance after" --> D7
    P5 -- "a bill's CREDIT part, returns and cancels of credit bills" --> P10
    D10 --> P7
    P10 -- "what is owed, overdue, statement, bills" --> Staff
```
