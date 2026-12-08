# Selling with no internet

In Nepalgunj the internet drops, and load-shedding takes the router with it. A customer at the
counter cannot wait. So **the Sell screen never waits for the network**.

## How it works

1. **The counter keeps its own copy** of what it needs to sell, in the browser's database
   (IndexedDB, through the Dexie library): products, sizes and colours, prices, barcodes, stock,
   shop settings. Every minute, and when the network comes back, it asks the server for what changed
   since last time (`GET /sync/pull`, page by page, from a *cursor*).
2. **A bill is saved on the device first.** Pressing *Complete sale* totals the bill, gives it the
   next bill number and stores it in the **outbox**, all in one IndexedDB transaction. The bill is
   done; it prints at once.
3. **The outbox is sent in the background** (`POST /sync/push`): right after each sale, then again
   after 2 s, 4 s, 8 s … up to 5 minutes while the network is down. The server answers per bill:
   - `saved`: it is in the books;
   - `duplicate`: it was already saved (an earlier answer was lost); nothing is saved twice;
   - `refused` with a reason (`totals_mismatch`, `unknown_variant` …): the bill stays on the device,
     marked, with *Try again* and *Print*, never *Delete*.
4. **The cloud icon** in the top bar shows what is waiting; pressing it lists the bills not yet
   settled and why.
5. **The app itself works offline.** The built app's files are kept on the device (a service worker,
   from `VitePWA`), so Sell opens with no internet, for up to 12 hours after the server last confirmed
   the login.

## Why it is built this way

- **Saved first, sent later** turns a network problem into a delay, not a lost sale.
- **Each bill carries a `clientUuid`** made on the device. If the answer to a push is lost, the
  device sends the bill again; the server finds the same `clientUuid` and answers `duplicate`. This
  is *idempotency*: doing it twice has the same effect as doing it once.
- **Refused bills are never dropped.** A bill is money that changed hands. If the server disagrees,
  a person must look at it.
- **Stock on the counter allows for bills not yet sent.** The stock shown is the server's figure
  minus what is still in the outbox, so the counter does not show pieces that were just sold.
- **Only Sell works offline.** Back-office pages (Home, Stock, Bills) ask the server directly; they
  say so when there is no internet. Counting stock keeps what was counted on the device, but posting
  the count needs the server.

## Ideas to take away

- **Design for the network failing, not for it working.** Ask "what if the answer never comes?" for
  every request.
- **Make retries safe, then retry freely.** With an idempotency key, the client can retry without
  fear; without one, a retry can double-charge.
- **Pull by cursor, in pages, one transaction per page.** A pull cut off half way resumes where it
  stopped instead of starting over.

## Try it

`make e2e` runs `tests/e2e/offline.spec.ts`: it cuts the network, sells, reconnects and checks the
bill arrives once. By hand: open Sell, turn on airplane mode, make a bill (it prints), turn the
network back on and watch the cloud icon settle. In code: `frontend/src/lib/offline/`,
`backend/apps/sales/services.py` (`push_sales`), `docs/frontend/offline.md`.
