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

## Cash session (shift)

```mermaid
stateDiagram-v2
    [*] --> Open: opening float counted
    Open --> Open: sales, cash in/out, expenses
    Open --> Counting: close shift
    Counting --> Closed: counted cash and QR total match
    Counting --> ClosedWithVariance: mismatch, reason given
    Closed --> [*]
    ClosedWithVariance --> [*]
```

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
