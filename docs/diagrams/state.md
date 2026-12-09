# State diagrams (Phase 1 built; stock count 2B; purchase and supplier payment 2C; credit 2D; expense 2F)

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

## Expense (built, 2F)

```mermaid
stateDiagram-v2
    [*] --> FromDrawer: Expense on Today (a cash step, offline too)
    [*] --> Outside: Add expense on the Expenses tab (bank, QR, owner's pocket)
    FromDrawer --> Counted: its day is closed
    Counted --> [*]
    Outside --> Reversed: reverse with a reason
    Outside --> [*]
    Reversed --> [*]
    note right of Counted: counted at Day close, so it never changes
    note right of Reversed: stays listed, struck through, and out of every total
```

## Customer payment (built, 2D)

```mermaid
stateDiagram-v2
    [*] --> Waiting: Receive credit at a counter (saved on the device, offline too)
    [*] --> Received: Receive payment on the customer's page (online)
    Waiting --> Received: sent; the server takes it once (clientUuid)
    Waiting --> Refused: more than owed, or not allowed
    Refused --> [*]: removed from the device
    Received --> Reversed: reverse with a reason
    Received --> [*]
    Reversed --> [*]
    note right of Received: ledger PAYMENT takes it off what is owed; cash counts in its counter's day
    note right of Reversed: ledger PAYMENT_REVERSED adds it back; an open day's expected cash goes down, a closed day stays
```

## A customer added at the counter (built, 2D)

```mermaid
stateDiagram-v2
    [*] --> OnDevice: added at Sell (name and phone; the device picks the id)
    OnDevice --> Saved: sent ahead of the bills that name it
    OnDevice --> Alias: the server already has this phone
    OnDevice --> Refused: not allowed, or not a phone number
    Alias --> Saved: the id becomes another name for that customer
    Saved --> [*]
    Refused --> [*]
```

## What a customer owes (built, 2D)

```mermaid
stateDiagram-v2
    [*] --> Settled
    Settled --> Owes: a bill on credit
    Owes --> Owes: more credit, a return, a part paid back
    Owes --> Overdue: owed more than the credit of the last N days
    Overdue --> Owes: paid down to the recent credit
    Owes --> Settled: paid back in full
    Overdue --> Settled: paid back in full
    Settled --> PaidAhead: a paid credit bill cancelled
    PaidAhead --> Settled: used by the next credit
```
