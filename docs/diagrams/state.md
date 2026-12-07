# State diagrams (planned, Phase 1–2)

## What it shows
The states a record can be in and the only allowed moves between them. These are designed from the
plan and will be enforced in services when built.

## Why it matters
Financial records only move forward. A completed bill is never edited or deleted: it is cancelled
(and keeps its number) or reversed by a return. This is the "append-only" rule (plan §7.1).

## Bill (sale)

```mermaid
stateDiagram-v2
    [*] --> InOutbox: saved on the device
    InOutbox --> Completed: synced (server recomputed totals)
    InOutbox --> SyncFailed: server rejected
    SyncFailed --> InOutbox: fixed, retried
    Completed --> Cancelled: cancel with reason (keeps its number)
    Completed --> PartlyReturned: return of some lines
    PartlyReturned --> FullyReturned: rest returned
    Completed --> FullyReturned: everything returned
    Cancelled --> [*]
    FullyReturned --> [*]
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

## Stock count

```mermaid
stateDiagram-v2
    [*] --> Open: start count
    Open --> Open: scan items (counted quantities)
    Open --> Review: finish scanning
    Review --> Open: recount
    Review --> Posted: post differences only (COUNT_CORRECTION movements)
    Posted --> [*]
```

## Purchase

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Draft: add lines, costs
    Draft --> Posted: post (stock in, supplier ledger, cost update)
    Posted --> [*]
    note right of Posted: corrections are reversing entries, never edits
```
