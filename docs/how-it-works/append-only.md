# Records that are never edited

## How it works

Bills, bill lines, payments, refunds, returns, cash movements, stock movements, price changes,
stock corrections and stock counts are **append-only**: rows are added, never changed or deleted.

- **In code:** services only ever create these rows.
- **In the database:** each migration runs `REVOKE UPDATE, DELETE ON <table> FROM hisabsar_app`. The
  app's role is not allowed to change them, whatever the code does. Tests try (`UPDATE … SET
  qty_delta = 5`) and expect *permission denied*.
- **A mistake is fixed with a new record:**
  - a wrong bill is *cancelled*: a refund is recorded and stock comes back; the bill keeps its number
    and stays in the list, marked cancelled;
  - goods brought back are a *return*, with its own number;
  - a wrong stock figure is *corrected* (a new movement with a reason) or *counted* (new movements
    for the differences).

### Ledger and level: the stock example

Stock has two tables:

| Table | Holds | Changes |
| --- | --- | --- |
| `StockMovement` (the ledger) | every change: +7 opening, −1 sale, +1 return, −1 damaged … | rows added only |
| `StockLevel` (the level) | what is on hand now, per item and outlet | updated with each movement |

Both are written in the **same transaction** by `record_movement` (`apps/inventory/services.py`), so
the level is always the sum of the ledger. The level is there so "what is on hand?" is one row, not a
sum over thousands. The ledger is there so "why is it 3?" always has an answer.

## Why it is built this way

- **Trust.** An owner who can edit yesterday's bill can make the books say anything; so can a
  dishonest employee, or a bug. A ledger that only grows can be checked: every rupee and every piece
  has a reason and a time.
- **Accounting has worked this way for centuries.** Accountants never rub out an entry; they post a
  reversing one. Hisabsar follows the same habit.
- **Offline sync needs it.** Two devices can add records without conflict. Editing the same row from
  two places is where sync gets hard.

## Ideas to take away

- **Store events, derive state.** The events (movements) are the truth; the state (level) is a cache
  of them, kept in step inside one transaction.
- **Enforce rules in the layer that cannot be bypassed.** A `REVOKE` in the database holds even if a
  future developer writes an `UPDATE` by mistake.
- **Locks prevent lost updates.** Two bills selling the same kurtha at the same moment both lock the
  item's level row (`select_for_update`) in turn, so both sales count. Rows are locked in a fixed
  order (by item ID) so two bills can never wait for each other forever (a *deadlock*).

## Try it

Products → any design → the history icon on a size: every movement with its date, and since 2B the
balance after each one. Cancel a bill on Bills: it stays, marked cancelled, and its items come back
in the history. In code: `apps/inventory/services.py`, any migration with `REVOKE`.
