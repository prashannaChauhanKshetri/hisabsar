# State diagrams (Phase 1 built; stock count built in 2B; purchase planned)

## What it shows
The states a record can be in and the only allowed moves between them. Sections marked **built** are
enforced in the services and the database; the others are designed from the plan.

## Why it matters
Financial records only move forward. A completed bill is never edited or deleted: it is cancelled
(and keeps its number) or reversed by a return. This is the "append-only" rule (plan §7.1).

## Bill (sale) (built, 1C–1D)

On the device, a bill waits in the outbox; on the server it is `COMPLETED` or `CANCELLED`. Returns are
records of their own (ADR 0014), so "partly returned" is worked out from them, not a state.

```mermaid
stateDiagram-v2
    [*] --> Pending: saved on the device, numbered, printed
    Pending --> Completed: server saved it (totals recomputed)
    Pending --> Renumbered: server saved it under the next free number
    Renumbered --> Completed: seen in Bills to send (reprint offered)
    Pending --> Refused: server refused it (reason kept)
    Refused --> Pending: Try again
    Completed --> Cancelled: cancel with a reason, money given back (keeps its number)
    Completed --> Completed: items returned or exchanged (a return record each)
    Cancelled --> [*]
    note right of Completed: money fields never change after this
```

## Cash day (built, 1E)

```mermaid
stateDiagram-v2
    [*] --> OnDevice: opened with the float (offline too, C2)
    OnDevice --> Open: reaches the server
    OnDevice --> Refused: the counter already had an open day
    Open --> Open: bills, refunds, cash in/out, expenses
    Open --> Closed: counted; any difference has a reason (C4)
    Closed --> [*]
    Refused --> [*]: removed by the owner
```

Closing needs the internet and nothing waiting on the device. A closed day never changes: a database
trigger refuses any update, and cash steps sent to it are refused with `day_closed`. One open day per
counter (a partial unique constraint). Bills that reach the server after the close count in the next day.

## Stock count (built, 2B)

```mermaid
stateDiagram-v2
    [*] --> Counting: first tag scanned (kept on the device)
    Counting --> Counting: scan or search, − / +, remove
    Counting --> [*]: start over (nothing saved)
    Counting --> Review: review differences (books read now)
    Review --> Counting: back to counting
    Review --> Posted: post (one clientUuid; a retry saves once)
    Posted --> [*]
    note right of Posted: COUNT_CORRECTION movements for the items that differ only. The count and its lines are kept, never edited.
```

While counting, the books are not shown, so the count is what is on the shelf. The draft lives in
the browser's storage (`hs-stock-count`), so a reload or a dropped connection loses nothing. The
books are read again, with their rows locked, at the moment of posting: a bill saved meanwhile is
allowed for.

## Purchase (built, 2C)

```mermaid
stateDiagram-v2
    [*] --> Draft: New purchase
    Draft --> Draft: scan items, pieces, cost, VAT, paid
    Draft --> [*]: Start over
    Draft --> Posted: Save (review first)
    Posted --> Cancelled: cancel with a reason
    Cancelled --> [*]
    Posted --> [*]
    note right of Draft: on the device only (hs-purchase-draft), never on the server
    note right of Posted: PURCHASE movements, latest cost, ledger PURCHASE (+ PAYMENT if paid)
    note right of Cancelled: CANCEL_REVERSAL movements, cost restored if untouched, ledger PURCHASE_CANCELLED
```

A purchase is never edited. A wrong one is cancelled, which keeps it and its number in the
statement, and entered again. Payments made with it stay; if the supplier now owes the shop, the
balance shows "Owes you".

## Supplier payment (built, 2C)

```mermaid
stateDiagram-v2
    [*] --> Paid: Pay supplier (not more than owed)
    Paid --> Reversed: reverse with a reason
    Paid --> [*]
    Reversed --> [*]
    note right of Reversed: ledger PAYMENT_REVERSED adds the amount back to what is owed
```
