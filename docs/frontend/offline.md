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

| `app/app-updates.tsx`, `VitePWA` in `vite.config.ts` | The built app's files stay on the device, so it opens with no internet. A new version waits for someone to press **Update** |
| `features/auth/remembered-session.ts` | Who was logged in, so Sell opens offline, for 12 hours after the server last answered |

| `features/sell/WaitingBills.tsx`, opened by `app/shell/SyncButton.tsx` | Press the sync icon: bills not settled with the server, why, and what to do |

## Why it is built this way

- **Saved first, sent later.** A bill is complete the moment it is in the outbox; the push is
  bookkeeping. Each bill leaves the outbox only once the server confirms it (saved or duplicate).
- **Refused bills are kept, never dropped.** They stay with the server's reason (`totals_mismatch`, …)
  and the badge says they need attention. The list offers **Try again** and **Print**, never delete.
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
- `tests/e2e/offline.spec.ts` uses the built app on port 4173 (the dev server does not keep its files on
  the device): reload and sell with the network cut, reconnect, and the 12-hour limit.

## Questions

- **Which pages open offline?** Only Sell. Any other page says it needs the internet and links to Sell.
- **What if the login ended while a device was offline?** Its next contact with the server sends it to the
  login page. Bills waiting on it stay there and are sent after the next login.
- **Does `make phone` open offline?** No. Browsers keep an app on the device only when they trust its
  certificate, and `make phone` uses a home-made one.

- **What if two devices are set to the same counter?** Both can print the same number while offline. The
  second bill to arrive gets the next free number (`Sale.printed_bill_no` keeps the old one), and the
  device asks for a reprint.
- **What if the browser's storage is cleared with bills waiting?** They are lost. Logging out is
  blocked while bills wait to be sent. A refused bill does not block it: it stays on the device.
