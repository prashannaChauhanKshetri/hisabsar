# Phase 2 — Back office

Status: **approved** (owner, 2026-12-08). 2A and 2B built; 2C next.

The owner asked to build every screen before testing by hand and before going online (0c waits).
After Phase 1 these menu items still show "comes in phase 2": **Home, Stock, Purchases, Customers,
Suppliers, Reports**. (Online catalog stays in Phase 4.) Plan §2.1, §12.7.7–12.7.11, §16 Phase 2.

**Exit (plan §16):** Femina's owner closes a full week using only Hisabsar's screens and reports.

## 1. Milestones (one branch each; backend + API + screen + tests + screenshots)

| # | Milestone | Contents |
| --- | --- | --- |
| 2A | **Home (owner's dashboard)** | KPI cards: today's sales (hero), cash vs QR, bills, average bill (no udhaaro card: Q1). Sales trend (last 7 / 30 days, BS dates), best sellers with size and colour, low stock, recent bills. BS date range filter. Works on the phone. A `reports` app with selectors only (reads); refunds and cancels are subtracted, so Home agrees with Day close and Bills. |
| 2B | **Stock** | Stock list (search, category, low / out / negative filters), a variant's movement ledger (opening, sales, returns, purchases, adjustments, running balance), adjustment with a reason (damaged, lost, found), **stock count by scanning** (count a shelf, see differences, post corrections). Append-only: corrections are new movements. |
| 2C | **Suppliers and purchases** | Suppliers (name, phone, address, PAN). Purchase entry: supplier, bill no. and date, lines by scan or search (or new variant), qty and cost; saving posts `PURCHASE` stock movements and sets the latest cost (Q3). Every purchase is paid when entered (Q2): no supplier balances; the supplier page lists purchases and totals. Print labels from a purchase (reuses 1B). |
| 2D | **Customers** | Customers only, no udhaaro (Q1): name and phone, optionally added to a bill on Sell (offline too), purchase history per customer. |
| 2E | **Reports** | Sales summary by day / month (BS), by product, size, colour, category; by payment method; slow movers (30 / 60 / 90 days); stock value at cost; purchases by supplier. Each exports to Excel (.xlsx). |
| 2F | **Cash book** | Every cash movement across days (bills in cash, refunds, cash in/out, expenses, supplier payments from the drawer) with a running balance; expenses list by category. |

Order: 2A → 2B → 2C → 2D → 2E → 2F. Each milestone ends with
`make sample` updated so the screen can be tried by hand with kurtha-only data.

## 2. Decisions

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Customers and udhaaro | **Customers only, no udhaaro** (owner, 2026-12-08). |
| Q2 | Buying from suppliers on credit | **No: purchases are always paid** (owner, 2026-12-08). No supplier ledger or dues. |
| Q3 | Cost when a design is bought again at a different cost | **Latest cost replaces** the variant's cost (owner, 2026-12-08). |
| Q4 | Paying for a purchase from the counter's drawer | Proposed: recorded as a cash-out on that day, so Day close stays right; paid from the bank or by QR it does not touch the drawer. To confirm when 2C starts. |

## 3. Rules kept

Money in whole NPR; append-only ledgers (fix with reversing entries); services for writes, selectors
for reads; every endpoint has `HasPerm`, a cross-tenant test and a query-count test; every screen in
light, dark, touch, phone, `en` + `ne`, BS dates, with loading / empty / error states; diagrams
(ER, class, DFD, activity, sequence, state) updated per milestone.

## 4. As built

### 2A Home (2026-12-08)

- `GET /reports/dashboard?firstDay&lastDay` (`reports.view`; at most 366 days). A new `reports` app
  with selectors only. Money is counted as the drawer counts it: bills made in the period, less
  money given back in the period, so a cancel today lowers today (as in Day close).
- On top of the plan, at the owner's request ("top selling, and many other insights"): sales by
  category, the sizes and colours that sell, the busiest hours, designs not selling (in stock, no
  sale in 30 days, older than 30 days), pieces in stock. Profit (sales without VAT, less cost at
  the time of sale) and stock value at cost only with `cost_price.view`.
- The trend always covers at least the 7 days ending on the period's last day.
- Screen: period tabs (a dropdown on phones; keys T, Y, W, M), the sales hero in gold with the
  notch and a sparkline, bills, average bill, cash and QR with shares, profit; sales by day
  (columns, with a table view), latest bills, top selling, what sells, busiest hours, running low,
  not selling. While another period loads, the last figures stay dimmed and keep their own
  comparison label.
- Cash and QR are two written figures with shares, not a two-colour bar: the brand teal and maroon
  fail the colour-blind separation check as a pair.
- The menu item is now "Customers" (no udhaaro, Q1).
- `make sample`: three weeks of bills, the catalogue added 45 days ago, two designs never sold.
- Tests: 13 API tests (figures, cancels and returns, the period before, checks, cross-shop,
  permission, cost hidden, query count), 7 unit tests, Playwright on 5 devices with screenshots.

### 2B Stock (2026-12-08)

- API (`inventory` app): `GET /stock` (every size and colour with what is on hand, in design,
  colour and the shop's size order; search, category, show all / low / out / below zero; offset
  pages) and `GET /stock/summary` (pieces, low, out, below zero; value at cost only with
  `cost_price.view`), both with `catalog.view`. `POST /stock/adjustments` (`stock.adjust`).
  `GET|POST /stock/counts`, `POST /stock/counts/preview`, `GET /stock/counts/{id}`
  (`stock.count`).
- A correction has a reason: damaged and lost take out, found puts back, other goes either way
  and needs a note. It is a `StockAdjustment` plus one `ADJUSTMENT` movement. A count keeps every
  line (books and counted) and posts `COUNT_CORRECTION` only for the items that differ; items not
  counted are left alone. The books are read with their rows locked when the count is posted.
  Both are idempotent (`clientUuid`) and append-only (the app role may not update or delete).
- Stock screen: four figures (pieces, value at cost, running low, below zero, which opens that
  list), search (`/`), category, show tabs with counts (a dropdown on phones), one card per
  design, the status as an icon and a word, Correct and History per item. History (shared with
  Products, moved to `components/ui`) now has a running balance and says why a correction was
  made.
- Count screen: a scanner types into the box and presses Enter (F2 focuses it); the camera on
  touch devices; search by name or code. The shop's items are loaded once for the count, so a
  scan is found on the device at once. The books are not shown while counting. The count is kept
  on the device until posted; Review shows the differences; Post (Ctrl+Enter from counting goes to
  Review). Past counts open in a drawer.
- Fix: a stock movement now takes its time from the clock when it is written (the model default
  kept Python's original clock, so the sample's opening stock was dated today, after the sales).
- `make sample`: a stained piece of IK-103 taken out 12 days ago; the Pathani shelf (PT-301)
  counted 6 days ago, one piece missing and one found.
- Tests: 15 API tests (order and filters, summary and cost, idempotent corrections, reason
  checks, counts, cross-shop, permissions, append-only, query count), a seed test (every item's
  history starts with opening stock and never goes below zero), 15 unit tests, Playwright on 5
  devices with screenshots.
