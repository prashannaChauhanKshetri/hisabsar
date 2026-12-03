# Phase 1 — Core POS

Status: **approved 2026-12-02**, with one change to P1: QR payment is a single tick (no
transaction digits). The shop's QR is printed on the counter; day close compares totals.

Builds plan §16 Phase 1 for Femina, using the owner's answers (2026-12-02, `docs/questions.md`
A4–A11) and the teal-and-gold reference design (`docs/design/`, ADR 0010). Everything runs locally
(mock or real API). The **pilot week** at the shop, the phase gate ("no lost or duplicated bills"),
needs the server, so **Phase 0c (deploy) comes before the pilot**.

## 1. Goal and exit criterion

The owner can do all of this, also with the network unplugged:
- Add products with sizes and colours.
- Print Code 128 price tags at a chosen label size.
- Scan or tap items into a cart, take cash or QR (or both), and print an 80 mm bill.
- Process a return or exchange.
- Close the day with a note count.

**Exit:**
- Every flow has backend tests: row-level security, cross-tenant isolation, idempotency, query counts.
- Every screen has Playwright tests and screenshots (light, dark, touch, phone).
- An "offline for 8 hours" test pushes the outbox with no lost or duplicated bills.

## 2. Decisions that need your approval

| # | Decision | Recommendation | Why |
| --- | --- | --- | --- |
| P1 | Payment methods | **Decided: cash, QR (a single tick: the shop's QR is printed on the counter, no transaction digits), and split cash + QR.** No udhaaro. Day close compares the QR total with the Fonepay merchant app. | Owner's choice, 2026-12-02. Dynamic QR stays in Phase 4. |
| P2 | VAT | **Shop setting: No VAT (default) / Included in price / Added on top.** VAT is computed per line and rounded half up to whole rupees (ADR 0009). | Your answer. Femina is PAN-registered, hence the default (Q10). |
| P3 | Discounts | **Line and bill discounts, as NPR or %. The owner has no limit.** Cashier limits and the manager PIN come with the Cashier role. | Only the Owner role exists (ADR 0007). |
| P4 | Which counter a device is | **The owner picks "this device is R1" in Settings (saved on the device); the server checks the register belongs to the shop.** Formal device pairing with tokens comes with the Cashier role. | Offline bill numbers are per register (plan §8.2), so each device needs a stable register. Pairing protects cashier devices, which don't exist yet. |
| P5 | Product photos | **Saved on the server's disk now, Cloudflare R2 once deployed (same code path). Resized to WebP on upload, without a background job.** | No job queue exists yet (B5), and resizing a ≤5 MB photo takes well under a second. |
| P6 | Printing | **Browser printing at exact sizes:** 80 mm bills and label sheets at the chosen mm size, through the printer's driver. Nothing prints automatically unless the shop turns it on (plan §12.5 rule 7). | Works offline with no extra software. Raw printer commands (TSPL/ESC-POS through a local agent) can come later if a printer needs them. |
| P7 | Opening stock | **Entered in the variant grid when creating a product** (stored as an `OPENING` stock movement). CSV/XLSX import added on 2026-12-03 as milestone 1G (A15). | Stock is kept in a notebook today (your answer). |
| P8 | Selling more than the recorded stock | **Allowed, with a warning on the screen and a "negative stock" flag for the owner.** | Plan §8.4: the item is already in the customer's hand. Blocking the sale would be worse. |
| P9 | Offline model | **Sell is local-first from day one:** the device's catalog copy (IndexedDB) and an outbox, with sync as a separate step. Not built online-first and converted later. | "Never block billing on an API call" is a core rule. Adding offline later means rebuilding Sell. |

## 3. Milestones (each: backend + API + frontend + tests + screenshots; one branch per step)

| # | Milestone | Contents |
| --- | --- | --- |
| 1A | **Catalog and stock** | Categories, products, size and colour attributes, **variant grid editor** (sizes × colours → price, cost, opening quantity, auto Code 128 barcode), photos per colour, product list (search, filters), append-only stock ledger and stock levels, price history. Cost is visible only with `cost_price.view`. |
| 1B | **Labels** | Label presets the owner defines (38×25 and 50×25 built in, plus custom mm; fields: shop name, product, size, colour, price, barcode). Pick products and quantities, see a **live preview at real size**, print, and print a test label. |
| 1C | **Sell (local-first)** | Catalog sync to the device and barcode scan (<100 ms, no network). Sell screen in the reference layout: catalog tiles, **variant picker**, cart panel, hold/recall, discounts, payment drawer (cash keypad, QR with last-4, split), success screen, 80 mm bill ("This is not a tax invoice"), outbox, `POST /sync/push` with idempotency keys, bill numbers `FEM-R1-8384-000001`, sync badge wired. |
| 1D | **Bills, cancel, returns** | Bills list (BS date range, payment method, status), bill detail with a receipt preview, reprint marked COPY, cancel with a reason (keeps its number), **return/exchange** against the original bill (never more than sold). |
| 1E | **Cash and day close** | Open a shift with a float, cash in/out, expenses. Close with a **denomination counter** (NPR 1000 … coins), QR total against the merchant app, variance with a reason, and a printable summary. |
| 1G | **Import products** | CSV or XLSX upload (template to download): products, sizes, colours, prices, cost and opening stock. Preview with errors per row before anything is saved; all-or-nothing. Added 2026-12-03 (A15). |
| 1F | **Hardware test and hardening** | Settings → Hardware test: scan test, test bill, test label. Offline tests: network cut mid-sale, duplicate pushes, 8-hour outbox. Update the diagrams (ER, state and sequence move from "planned" to "built"). |

## 4. What is not in Phase 1

- Udhaaro and customers (not needed).
- Stitching orders.
- Cashier and Manager roles, with their discount limits and PIN override.
- Dynamic QR.
- Purchases and suppliers (Phase 2).
- Dashboard and reports (Phase 2).
- Online catalog (Phase 4).

## 5. Risks

| Risk | Mitigation |
| --- | --- |
| Lost or duplicated bills when the network drops | Idempotency key = the bill's `client_uuid`. An outbox item is deleted only after the server confirms. Playwright cuts the network mid-sale and replays pushes. |
| Device and server disagree on totals | The server recomputes every total from the lines and rejects mismatches. Shared money and VAT fixtures run in both test suites (like the calendar fixtures). |
| Two devices reuse a bill number | Numbers are per register and fiscal year, with a unique constraint on the server. The register is chosen per device (P4). |
| Label printer cannot be set to the exact size | Live preview at real size plus a test-label button. Custom sizes in mm. |
| Phase is large | Six milestones, each shippable and tested on its own. |
