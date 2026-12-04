# Phase 1C — Sell (local-first)

Status: **approved 2026-12-03** (all recommendations, with the changes in §2a). Builds milestone 1C of [Phase 1](phase-1.md) on the
decisions already approved there (P1 cash/QR/split, P2 VAT setting, P3 discounts, P4 register per
device, P6 browser printing, P8 sell below zero, P9 local-first). Plan sections used: §7.2 sales and
payments, §8.1 checkout, §8.2 bill numbers, §8.4 sync, §12.7.1 Sell screen.

## 1. Goal

At the counter, with or without network: scan or tap items into a cart, give discounts, take cash,
QR or both, see the change, print an 80 mm bill. The bill is saved on the device in under a second
and reaches the server when the network allows, exactly once.

**Done when:**
- Billing never waits for the server (the Playwright test sells with the network cut).
- A bill pushed twice, or by two retries at once, is stored once (backend test).
- The server recomputes every total and refuses a bill whose numbers do not add up.
- Device and server compute the same totals from the same shared fixtures
  (`shared/bill-fixtures.json`, like the calendar fixtures).
- Screens pass on desktop, laptop, tablet (touch) and phone, light and dark, with axe.

## 2. Decisions that need your approval

| # | Decision | Recommendation | Why |
| --- | --- | --- | --- |
| S1 | **Changing the price at the counter** (bargaining) | **Not allowed: give a discount instead** (NPR or %, per line or on the whole bill). The bill shows the price and the discount. | The price list stays true, every rupee off shows up in the discount report, and a later Cashier limit (P3) works on one thing: discounts. |
| S2 | **Bill-number prefix** (`FEM` in `FEM-R1-8384-000001`) | **A shop setting, `FEM` for Femina; it cannot change once the first bill is made.** | The plan fixes the format but not where the prefix comes from. Changing it later would break the bill series. |
| S3 | **Bill discount when VAT is on** | **Spread over the lines in proportion to their amounts, whole rupees, remainder to the largest lines.** VAT is then computed per line, rounded half up (ADR 0009). No effect while VAT is off (Femina's default). | Each line's VAT must be on what was really charged for it; spreading keeps line totals adding up to the bill total exactly. |
| S4 | **VAT rate** | **One rate per shop, changeable in Settings (13 % suggested),** next to the VAT mode. Per-product rates later if a shop sells exempt goods. | All of Femina's goods are clothing at one rate; per-product rates would add a field to every product for nothing today. |
| S5 | **What the bill shows** | Shop name, address, phone, PAN; bill number; BS date and time (AD too if the device shows both); lines (name, size, colour, qty × price, discount); subtotal, discount, VAT (only when on), total; paid by cash / QR with tendered and change; a footer the shop can edit; **"This is not a tax invoice"** while VAT is off. | Plan §12.7.1 and A7. The address and phone come from Settings → Shop. |
| S6 | **Held carts** (Hold / Recall) | **Kept on the device only,** cleared after 24 hours. | A held cart is not a sale and never needs the server; works offline. |
| S7 | **Shift (cash session) before selling** | **Not required in 1C.** 1E adds shifts and will ask you whether a shift must be open before selling. | Keeps 1C shippable on its own. Bills sold before 1E simply have no shift. |
| S8 | **WhatsApp on the success screen** | **Later** (with customers, phase 2). The success screen has Print and New sale. | No customer phone numbers exist in phase 1 (A9). |

## 2a. Owner's answers (2026-12-03)

- **No VAT by default.** Settings → Shop has the VAT mode (none / included / added on top) and the
  rate. With no VAT the bill is titled **Estimate** and says "This is not a tax invoice"; with VAT
  it is a **Tax invoice** with the shop's PAN/VAT number and the VAT line.
- **The bill is laid out properly:** fixed 80 mm columns, right-aligned tabular amounts, names that
  wrap instead of being cut, clear rules between header, lines and totals. Tested by a screenshot
  of the print sheet, not only by its text.
- **No hardware barcode scanner yet: the phone camera scans for now** (owner, 2026-12-03). Sell is
  built for **search and tap**: the search box takes a name, a design code (`A-12`) or a barcode, and
  tapping a product opens the size × colour picker. A **Scan** button opens the phone's camera and
  reads the Code 128 tags we print (1D labels); a read barcode goes through the same lookup as typed
  text. The decoder is bundled with the app, so scanning works offline. A USB/Bluetooth scanner added
  later needs no new code: it types the barcode and Enter into the same search box.
- **Money insights for the owner.** The screens are Phase 2 (dashboard and reports), but from 1C.1
  every sale line stores what they need, so no history is lost: the **cost at the time of sale**
  (for profit and margin), the list price and the discount given, and each payment's method. Planned
  insights: sales, profit and margin by day/week/month; discounts given; cash vs QR; average bill;
  best sellers and slow movers; profit by category; stock value at cost.
- **CSV/XLSX product import** is milestone 1G of Phase 1 (A15).

## 3. How it works

```
Scan / tap ──► cart (device) ──► Pay ──► bill saved in IndexedDB (outbox) ──► print
                                               │
                                   when online ▼
                          POST /sync/push (idempotent by client_uuid)
                          server: recompute totals, check number, write sale +
                          lines + payments + SALE stock movements in one transaction
```

- **Catalog on the device.** `GET /sync/pull?cursor=` returns products, variants, options,
  categories, stock levels and shop settings changed since the cursor (`updated_at`, `id`). The
  device stores them in Dexie and pulls every 60 s and on reconnect. Scanning looks up the barcode
  in IndexedDB only. About 8,000 variants (A11) is well within IndexedDB. Search runs on the
  device too, so it is instant offline.
- **Bill numbers.** The device keeps the next number for its register and fiscal year. A pull also
  returns the server's last number for that register, and the device takes whichever is higher.
  A wiped device therefore never reuses a number the server has seen. The server keeps
  `(register, fiscal_year, seq)` unique and moves the register's counter forward.
- **Push.** Bills are pushed in order. Each one is deleted from the outbox only after the server
  confirms it. Errors are handled like this:
  - A network error is retried with backoff.
  - A bill the server refuses (for example, totals that don't add up) stays on the device, marked
    "needs attention", and the sync badge shows it. It is never dropped silently.
- **Price changed on the server while offline:** the price actually charged is kept (§8.4).
- **Stock shown on the device** = last known level minus the device's own unsynced sales.
  Selling below zero is allowed with a warning (P8).
- **Money maths** lives in one place per side and is tested against the shared fixtures:
  - Backend: `apps/sales/pricing.py`.
  - Frontend: `src/lib/bill-maths.ts`.

  Totals are computed per line in this order: price × qty − line discount − share of the bill
  discount, then VAT (none / included / added on top). Money is integers only.

## 3a. Adding to the cart and checking out: how it looks and feels (owner, 2026-12-03: "properly managed, no AI slop")

**Approved by the owner 2026-12-03.** Built in 1C.4 and 1C.5. Every part works in light and dark mode, in touch mode
(48 px targets), on phones, in English and Nepali, and from the keyboard.

**When an item is added, the cart itself is the confirmation. There are no pop-up toasts.**
Toasts pile up during fast billing, cover the cart, and say nothing the screen doesn't already show.
- A new line appears in the cart with a brief sage highlight (0.6 s; none when the device asks for
  reduced motion). Adding the same size and colour again raises its quantity instead of adding a
  second line, and that line is the one highlighted.
- The item count and the total update at the same moment, in tabular figures, so the amounts don't
  jump sideways.
- On a phone the cart is not on screen. A bar stays at the bottom: "3 items · NPR 4,450 · Pay". It
  pulses once when something is added, and tapping it opens the cart.
- Screen readers hear "Added Indian Kurtha, M, Black. 3 items, NPR 4,450."
- Selling more than the recorded stock is allowed (P8). The line gets a small "Stock: 0" note
  instead of a dialog that stops billing.
- Toasts are kept for things that are not on screen: the connection dropping, a bill the server
  refused, a print that failed.

**Checkout opens as a panel over the cart (full screen on phones), not a new page.**
- Top: the amount to pay, large, with "Estimate" or "Tax invoice" under it (the shop's VAT mode).
  The bill's lines fold into one row ("3 items"), which opens the full list. Subtotal, discount and
  VAT are shown only when they are not zero.
- Payment method: **Cash**, **QR** or **Split**, as three large tabs. Cash is the default.
- Cash: a number pad (on phones and in touch mode; the keyboard elsewhere) and quick amounts. The
  quick amounts are the exact amount, then the next notes up: for NPR 4,450 that is 4,450, 4,500,
  5,000. **Change to give** is the largest number on the panel once the cash covers the bill.
- QR: one tick, "Customer paid by QR" (A12), and the amount.
- Split: the cash amount is typed in; the QR part is the rest, worked out automatically.
- **Complete sale** is the gold button. It stays disabled, with the reason shown under it ("NPR 50
  more needed"), until the payment covers the bill. Enter completes the sale; Esc goes back to the
  cart with nothing lost.
- After the sale: the bill number, the change to give (large), **Print bill**, and **New sale** as
  the main button (Enter). The bill is already saved on the device at this point, online or not.
- Nothing on this path waits for the network.



| Step | Branch | Contents |
| --- | --- | --- |
| 1C.1 | `feat/sales-core` | `sales` app: `BillSequence`, `Sale`, `SaleLine` (with cost and list price at the time of sale), `Payment` (RLS, append-only); `pricing.py` with shared fixtures; `record_sale` service (idempotent by `client_uuid`, recomputes totals, validates bill number and fiscal year, payments = total, writes `SALE` stock movements); `POST /sync/push`. Tests: RLS, cross-tenant, idempotency (also two pushes at once), totals mismatch, query count. Diagrams: ER, class, sequence move to "built". |
| 1C.2 | `feat/sync-pull` | `GET /sync/pull` with cursor; shop settings (VAT mode and rate, default none; bill prefix S2, address, phone, bill footer, **shop logo**, which replaces the initials placeholder in the top bar, on the login page and on the bill) in Settings → Shop; "This device is register R1" in Settings (P4). |
| 1C.3 | `feat/device-store` | Dexie database (catalog, stock, outbox, holds, counters), pull loop, push loop with backoff, sync badge wired to the outbox, `bill-maths.ts` on the shared fixtures, local bill numbers. |
| 1C.4 | `feat/sell-screen` | Sell screen (§12.7.1), built for search and tap: search (name, code or barcode), category chips, product cards, variant picker (size × colour with stock), cart with quantity stepper and line/bill discounts, Hold/Recall, keyboard keys (F2 search, F4 pay, F8 hold). |
| 1C.4b | `feat/camera-scan` | Scan price tags with the phone's camera (A14), offline, through the same lookup as a typed barcode. |
| 1C.5 | `feat/checkout` | Payment drawer (Cash with keypad, quick amounts and change; QR single tick; Split), success screen, 80 mm bill print, "Print the bill automatically" setting (off by default, P6). |
| 1C.6 | `test/offline-sell` | Playwright: sell with the network cut, reconnect, bill reaches the server once; duplicate push; a refused bill shows "needs attention". |

## 5. Risks

| Risk | Mitigation |
| --- | --- |
| Two devices both set to R1 make the same bill number | The server refuses the second number (unique constraint), and that bill shows "needs attention" on the device. Settings warns that each device needs its own register. Formal pairing comes with the Cashier role. |
| Device clock is wrong | `billed_at` is the device time, as printed on the bill. The server also stores when it received the bill, and flags gaps of more than a day. |
| Browser storage cleared with unsynced bills | Settings shows the unsynced count. Logging out is blocked while bills are waiting. The sync badge shows the count all day. |
| Device and server totals disagree | Shared fixtures in both test suites. The server refuses mismatches (the bill stays on the device) and never "fixes" them quietly. |
