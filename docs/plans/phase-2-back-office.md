# Phase 2 — Back office

Status: **approved** (owner, 2026-12-08). 2A built; 2B next.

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
