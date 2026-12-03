# The device store: selling with no network

## What

Milestone 1C.3 of [Phase 1C](../plans/phase-1c-sell.md). A counter device keeps its own copy of
what it needs to sell, saves every bill on the device first, and syncs with the server when it can.
Billing never waits for the network.

| File | Does |
| --- | --- |
| `lib/bill-maths.ts` | Bill totals on the device; same rules as `apps/sales/pricing.py`, both pass `shared/bill-fixtures.json` |
| `lib/offline/db.ts` | The IndexedDB database (Dexie): catalog, stock, bill counters, outbox, held carts, pull state |
| `lib/offline/bill-numbers.ts` | `FEM-R1-8384-000125`: the next number per register and fiscal year; never below the server's |
| `lib/offline/outbox.ts` | `saveSale`: total, number and store a bill in one transaction; unsynced quantities for stock |
| `lib/offline/sync.ts` | `pullCatalog` (pages from `GET /sync/pull`) and `pushOutbox` (to `POST /sync/push`) |
| `lib/offline/engine.ts` | The loops: push after each sale and retry with growing waits; pull every minute and on reconnect; feed the sync badge |
| `lib/offline/events.ts` | "The outbox changed", so the Sell screen and the engine never import each other |
| `app/offline-sync.tsx` | Starts the engine with the generated API calls, for people with `sales.create` on a device that has chosen its counter |

## Why it is built this way

- **Saved first, sent later.** A bill is complete the moment it is in the outbox; the push is
  bookkeeping. Each bill leaves the outbox only once the server confirms it (saved or duplicate).
- **Refused bills are kept, never dropped.** They stay with the server's reason (`totals_mismatch`,
  `bill_number_taken`, …) and count in the badge as failed until someone deals with them (1C.6).
- **Bill numbers come from the device** so it can bill offline. After a pull the device keeps the
  higher of its own counter and the server's, so a wiped device never reuses a number.
- **One transaction per pulled page,** stored with its cursor, so a pull cut off half way resumes
  where it stopped. Choosing another counter starts a fresh pull and drops the old outlet's stock.
- **Exact integer maths:** `floorDiv` instead of floating-point division, so large amounts round
  exactly as the server does.
- **The engine lives in `lib` with the API calls passed in;** `app/offline-sync.tsx` wires the
  generated client. That keeps `lib` free of HTTP (architecture rule) and makes it testable with
  plain functions.
- **Retries wait 2 s, 4 s, 8 s … up to 5 minutes,** and start over when the network comes back.
- **Per shop for free:** IndexedDB belongs to the origin, and the origin is the shop's subdomain.

## How to test

- Unit: `lib/bill-maths.test.ts` (shared fixtures), `lib/offline/offline.test.ts` (numbering,
  fiscal-year reset, server high-water mark, paging and resume, register change, push outcomes,
  network failure, engine and badge). Tests run on `fake-indexeddb`, one fresh database each.
- End to end: `tests/e2e/device-store.spec.ts` chooses counter R1 and reads the browser's database.
- Selling with the network cut is 1C.6 (`test/offline-sell`).

## Questions

- **What if two devices are set to the same counter?** The server refuses the second bill with a
  number it already has (`bill_number_taken`); that bill shows as needing attention.
- **What if the browser's storage is cleared with bills waiting?** They are lost. Logging out will be
  blocked while bills wait, and Settings will show the count (plan §5).
