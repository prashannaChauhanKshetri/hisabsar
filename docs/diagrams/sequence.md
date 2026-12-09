# Sequence diagrams

## What it shows
The messages between the parts of the system, in time order:
- **Built:** login, as it runs through every layer; an offline sale followed by sync; how bill
  numbers stay unique; a credit sale offline and the payment back at the counter; a report and its
  Excel file.

## Why it matters
- The login sequence shows where each security check happens: shop from the host, CSRF, lockout,
  membership, row-level security.
- The sync sequence shows why a bill is never lost or duplicated.

## 1. Login (built)

```mermaid
sequenceDiagram
    autonumber
    actor U as Owner
    participant B as Browser (React)
    participant V as Vite proxy (dev) / Caddy (prod)
    participant T as TenantMiddleware
    participant X as django-axes
    participant L as LoginView
    participant S as accounts.services
    participant DB as PostgreSQL

    B->>V: GET /api/v1/auth/me (Host femina.hisabsar.com)
    V->>T: forward, Host unchanged
    T->>DB: SELECT tenant WHERE slug='femina'
    T->>DB: BEGIN, set_config('app.tenant_id', id, true)
    T->>T: MeView: no session for this shop
    T-->>B: 401 not_authenticated + csrftoken cookie
    U->>B: email, password
    B->>V: POST /auth/login (X-CSRFToken)
    V->>T: forward
    T->>L: request (shop = Femina)
    L->>L: check CSRF, validate input
    L->>S: log_in(email, password)
    S->>X: authenticate()
    X->>DB: locked? (email + IP)
    alt locked
        X-->>B: 429 account_locked
    else not locked
        X->>DB: check password (Argon2id)
        alt wrong password
            X->>DB: count failure (kept: not rolled back)
            L-->>B: 401 invalid_credentials
        else correct
            S->>DB: membership in Femina? (RLS: Femina rows only)
            S->>DB: new session, audit 'login'
            L-->>B: 200 Session {user, tenant, permissions}
        end
    end
    T->>DB: COMMIT
```

## 1b. Log out all devices (built, 3A)

Each session keeps a hash of the person's password and their *session generation*. Django checks it on
every request, so raising the generation ends every session of that person at its next request.

```mermaid
sequenceDiagram
    autonumber
    actor O as Owner
    participant P as Browser (Settings, Account)
    participant API as LogoutEverywhereView
    participant S as accounts.services
    participant DB as PostgreSQL
    participant C as Another device (a counter)

    O->>P: Log out all devices, then confirm
    P->>P: bills waiting on this device? then stop and say so
    P->>API: POST /auth/logout-everywhere (X-CSRFToken)
    API->>S: log_out_everywhere (a member of this shop)
    S->>DB: user.session_generation + 1
    S->>DB: audit 'logout.everywhere' (IP, browser)
    S->>DB: delete this session
    API-->>P: 204
    P->>P: forget the session, go to Login
    C->>DB: next request: the session's hash no longer matches
    DB-->>C: 401 not_authenticated
    C->>C: Login screen, but the counter and its waiting bills stay on the device
```

## 2. Offline sale, then sync (device store built in 1C.3; the Sell screen comes in 1C.4)

```mermaid
sequenceDiagram
    autonumber
    actor C as Cashier
    participant P as POS (browser)
    participant I as IndexedDB (catalog + outbox)
    participant API as POST /sync/push
    participant DB as PostgreSQL

    C->>P: scan barcode
    P->>I: find variant (no network)
    C->>P: pay
    P->>I: save bill: client_uuid, FEM-R1-8384-000125
    P->>C: print bill (under 1 s)
    Note over P,I: offline: the badge shows "1 bill syncing"
    P->>API: push bill (Idempotency-Key = client_uuid)
    API->>DB: key seen before?
    alt new
        API->>DB: one transaction: sale, lines, payments,<br/>stock movements, ledger entry
        API-->>P: 201 + server ids
    else duplicate (retry after a lost reply)
        API-->>P: 200 + the stored answer
    end
    P->>I: delete from outbox
```

## 2b. Sync push on the server (built, 1C.1)

The device side (outbox, badge) arrives with the Sell screen in 1C.4; this is what the server does
today with `POST /api/v1/sync/push`.

```mermaid
sequenceDiagram
    autonumber
    participant P as POS
    participant V as SyncPushView
    participant S as sales.services
    participant DB as PostgreSQL (RLS)

    P->>V: register_id + bills in order
    V->>DB: register active in this shop?
    alt no
        V-->>P: 400 unknown_register
    end
    loop each bill, in its own savepoint
        S->>DB: client_uuid seen before?
        alt yes
            S-->>V: duplicate (safe to forget)
        else no
            S->>S: bill number shape, variants exist,<br/>recompute totals, payments add up
            alt a check fails
                S-->>V: refused + code (keep it, show it)
            else all good
                S->>DB: sale, lines, payments,<br/>stock movements (SALE), bill sequence
                S-->>V: saved
            end
        end
    end
    V-->>P: 200 one result per bill
```

One bad bill never blocks the ones behind it. If two pushes of the same bill race, the unique
`client_uuid` makes the second one a duplicate rather than a second sale.

## 2c. Sync pull: the counter's offline catalog (built, 1C.2)

```mermaid
sequenceDiagram
    autonumber
    participant P as POS
    participant V as SyncPullView
    participant Q as sales.selectors
    participant DB as PostgreSQL (RLS)

    P->>V: GET /sync/pull?register=R1&cursor=…
    V->>DB: register active in this shop?
    loop while hasMore
        V->>Q: sync_pull(cursor)
        Q->>DB: per kind: updated_at, id after the cursor,<br/>older than 5 s, 500 at most
        Q-->>V: categories, options, products, variants,<br/>stock of R1's outlet, R1's bill numbers
        V-->>P: page + new cursor + shop settings
        P->>P: store the page, keep the cursor
    end
```

The cursor keeps one position per kind of row, so a page never repeats or skips a row. Rows from the
last 5 seconds wait for the next pull: a write still committing can carry an earlier time than one
already visible. Nothing is deleted on the server, so the device never needs tombstones; a product
that is not on sale has `isActive: false`. Adding or removing a photo marks its product changed.

## 3. Bill numbers never collide (built, 1C.6; plan §8.2)

```mermaid
sequenceDiagram
    participant R1 as Register R1 (offline)
    participant R2 as Register R2 (offline)
    participant S as Server
    R1->>R1: own counter: FEM-R1-8384-000124
    R2->>R2: own counter: FEM-R2-8384-000057
    R1->>S: push 000124
    R2->>S: push 000057
    S->>S: unique (register, fiscal year, seq): no clash between registers
    S-->>R1: saved
    S-->>R2: saved
    Note over R1,S: Two devices set to the same counter by mistake: the later bill<br/>is saved under the next free number, and the device offers a reprint
    Note over S: Shrawan 1: each register starts at 000001 for the new fiscal year
```

## 4. Credit sold offline, then received at the counter (built, 2D)

```mermaid
sequenceDiagram
    autonumber
    actor C as Cashier
    participant P as Counter (browser)
    participant I as IndexedDB (customers, outbox, payment outbox)
    participant API as API
    participant DB as PostgreSQL

    Note over P,I: no internet
    C->>P: Customer (F6): new, name and phone
    P->>I: customer with an id made on the device, and in the customer outbox
    C->>P: Credit, NPR 500 paid now
    P->>I: bill with customerId, payments CASH 500 + CREDIT 1,500
    P->>C: print: customer, Credit 1,500
    Note over P,I: back online
    P->>API: POST /sync/push with customers [the new one] and sales [the bill]
    API->>DB: create the customer (or alias if the phone is known)
    API->>DB: save the bill, ledger CREDIT +1,500, balance after 1,500
    API-->>P: customers saved, bills saved
    P->>API: GET /sync/pull (customers changed)
    API-->>P: customers with their balances (the last few seconds wait for the next pull)

    C->>P: Receive credit (F10): the customer
    P->>API: GET /customers/{id} (online: the server's balance)
    API-->>P: balanceNpr
    C->>P: NPR 500 in cash
    P->>I: payment with clientUuid, in the payment outbox
    P->>API: POST /customers/{id}/payments
    API->>DB: lock the drawer and the customer, not more than owed
    API->>DB: payment and ledger PAYMENT −500, counted in this counter's day
    API-->>P: saved (the same answer if sent again)
    P->>I: payment sent, Day close shows Credit received
```

## 5. A report, then its Excel file (built, 2E)

```mermaid
sequenceDiagram
    autonumber
    actor O as Owner
    participant P as Browser (Reports)
    participant API as API (reports views)
    participant S as reports.selectors
    participant X as reports.exports (openpyxl)
    participant DB as PostgreSQL

    O->>P: Reports, Sales summary, This fiscal year
    P->>P: period to AD days, rows by month, kept in the address
    P->>API: GET /reports/sales-summary?firstDay&lastDay&by=month
    API->>API: reports.view, period at most 366 days
    API->>S: sales_summary(shop, days, month, BS)
    S->>DB: bills made, money given back, VAT back: per Nepal day (a fixed number of queries)
    DB-->>S: sums per day (only this shop's rows: row-level security)
    S->>S: days into BS months, and the total over the whole period
    S-->>API: rows and total
    API-->>P: JSON
    P->>O: chart, table, total, how it is counted

    O->>P: Excel (Ctrl+E)
    P->>API: GET /reports/sales-summary:export?…&language=ne
    API->>S: the same rows
    API->>X: rows, headings in Nepali, BS labels and AD dates
    X->>X: whole-rupee cells with 1,25,000 format, SUM total, text never a formula
    X-->>API: .xlsx bytes
    API->>DB: audit log: report.downloaded, file, days, language, who (3A)
    API-->>P: attachment femina-sales-summary-2083-04-01_2084-03-31.xlsx
```

## 6. The cash book, and a day opened (built, 2F)

```mermaid
sequenceDiagram
    autonumber
    actor O as Owner
    participant P as Browser (Cash, Cash book tab)
    participant API as API (cashbook views)
    participant S as cashbook.selectors
    participant DB as PostgreSQL

    O->>P: Cash and Day close, Cash book, This month
    P->>API: GET /cash/book?firstDay&lastDay
    API->>API: cash.close_session, period at most 366 days
    API->>S: cash_book(shop, days)
    S->>DB: counter-days opened in the period, each figure a subquery over the day's window
    DB-->>S: one row per day, with its sums (only this shop's rows)
    S->>DB: supplier payments in the period, not reversed
    S->>S: expected (kept at close, or worked out while open), difference, left the drawer
    S-->>API: rows, total, supplier payments
    API-->>P: JSON
    P->>O: a row per day, the total, paid to suppliers apart

    O->>P: opens a day
    P->>API: GET /cash/book/{dayId}
    API->>S: book_day(shop, day)
    S->>DB: cash bills, cash given back, credit received in cash, cash steps
    S->>S: in time order, adding up what the drawer should hold
    S-->>API: steps with a running balance
    API-->>P: JSON
    P->>O: the day's cash, step by step, and the count at close
```
