# Phase 2 — Back office

Status: **approved** (owner, 2026-12-08). 2A, 2B and 2C built; 2D next (details asked when it starts).

The owner asked to build every screen before testing by hand and before going online (0c waits).
After Phase 1 these menu items still show "comes in phase 2": **Home, Stock, Purchases, Customers,
Suppliers, Reports**. (Online catalog stays in Phase 4.) Plan §2.1, §12.7.7–12.7.11, §16 Phase 2.

**Exit (plan §16):** Femina's owner closes a full week using only Hisabsar's screens and reports.

## 1. Milestones (one branch each; backend + API + screen + tests + screenshots)

| # | Milestone | Contents |
| --- | --- | --- |
| 2A | **Home (owner's dashboard)** | KPI cards: today's sales (hero), cash vs QR, bills, average bill (an udhaaro card comes with 2D: Q1). Sales trend (last 7 / 30 days, BS dates), best sellers with size and colour, low stock, recent bills. BS date range filter. Works on the phone. A `reports` app with selectors only (reads); refunds and cancels are subtracted, so Home agrees with Day close and Bills. |
| 2B | **Stock** | Stock list (search, category, low / out / negative filters), a variant's movement ledger (opening, sales, returns, purchases, adjustments, running balance), adjustment with a reason (damaged, lost, found), **stock count by scanning** (count a shelf, see differences, post corrections). Append-only: corrections are new movements. |
| 2C | **Suppliers and purchases** | Suppliers (name, phone, address, PAN) with a **balance owed** (Q2). Purchase entry: supplier, bill no. and date, lines by scan or search, qty and cost; saving posts `PURCHASE` stock movements and sets the latest cost (Q3). Each purchase is **paid, part paid or on credit**; **Pay supplier** later; supplier ledger (statement). Print labels from a purchase (reuses 1B). Design: §5. |
| 2D | **Customers and udhaaro** | Customers (name, phone); **udhaaro** (Q1): a bill fully or partly unpaid on a named customer, from Sell (offline too); **Receive payment**; customer ledger (statement) and balance; purchase history; an udhaaro card on Home. Cash received counts in the drawer, shown apart at Day close (Q8). Details asked when 2D starts. |
| 2E | **Reports** | Sales summary by day / month (BS), by product, size, colour, category; by payment method; slow movers (30 / 60 / 90 days); stock value at cost; purchases by supplier. Each exports to Excel (.xlsx). |
| 2F | **Cash book** | Every cash movement across days (bills in cash, refunds, udhaaro received, cash in/out, expenses) with a running balance; expenses list by category. Supplier payments are listed apart: they never touch the drawer (Q4, Q9). |

Order: 2A → 2B → 2C → 2D → 2E → 2F. Each milestone ends with
`make sample` updated so the screen can be tried by hand with kurtha-only data.

## 2. Decisions

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Customers and udhaaro | **Udhaaro: yes** (owner, 2026-12-08, changed from "customers only" the same day). Built in 2D. |
| Q2 | Buying from suppliers on credit | **Yes: paid, part paid or on credit** (owner, 2026-12-08, changed from "always paid" the same day). Supplier ledger and *Pay supplier*, built in 2C. |
| Q3 | Cost when a design is bought again at a different cost | **Latest cost replaces** the variant's cost (owner, 2026-12-08). |
| Q4 | Paying for a purchase from the counter's drawer | **No: purchases are kept apart from the drawer** (owner, 2026-12-08). A purchase never changes Day close; if notes did leave the drawer, the owner records a cash out on Cash by hand. |
| Q5 | Supplier VAT in the cost price | **Not in the cost by default**: the owner's auditor handles VAT (owner, 2026-12-08). A shop setting can include it (§5.3). |
| Q6 | Bill discount and transport on a purchase | **Neither** (owner, 2026-12-08): the cost per piece is the supplier line's rate. |
| Q7 | A purchase entered wrongly | **Cancel the whole purchase and enter it again** (owner, 2026-12-08). Cancelling takes its pieces back out; the purchase stays, marked cancelled. |
| Q8 | Udhaaro paid back in cash at the counter | **Goes into the drawer, shown as udhaaro** (owner, 2026-12-08): Day close expects it, on its own line "Udhaaro received", apart from sales. QR or bank payments do not touch the drawer. |
| Q9 | Paying a supplier's dues in cash | **Kept apart from the drawer, like Q4** (owner, 2026-12-08). |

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
- The menu item is now "Customers" (no udhaaro, Q1 at the time; it becomes "Customers & Udhaaro" in 2D).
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

### 2C Suppliers and purchases (2026-12-08)

- API (`purchasing` app): `GET|POST /suppliers`, `GET|PATCH /suppliers/{id}`,
  `GET /suppliers/{id}/ledger`, `POST /suppliers/{id}/payments`, and, beyond the design,
  `POST /suppliers/{id}/payments/{pid}/reverse` (a payment entered wrongly is reversed with a
  reason, never deleted). `GET|POST /purchases`, `GET /purchases/{id}`, `POST /purchases/{id}/cancel`.
  Buying needs `purchases.create` and `cost_price.view`; paying and reversing need `suppliers.pay`.
- As designed in §5: no drafts on the server; VAT per line, half up, at the shop's rate; the VAT-in-cost
  setting (Q5) is copied onto each purchase; the same supplier bill twice is refused while posted
  (`supplier_bill_exists`); paying more than owed is refused (`more_than_owed`); cancelling restores
  the old cost only if it is untouched and no later posted purchase bought the item; stock may go
  below zero. The supplier's balance is kept on the supplier and as `balance_after_npr` on every
  ledger entry, changed together under a row lock.
- Append-only in the database: purchase lines and ledger entries cannot be updated or deleted;
  purchases and payments allow updates only to their cancel or reverse columns (column grants).
- `GET /stock` now returns each item's `costNpr` to users with `cost_price.view` (the New purchase
  screen shows the last cost); purchase lines return the selling price, for labels.
- Screens: Suppliers (owed most first; Active / With a balance / All), a supplier's page with the
  statement (Owed after on each line), Pay supplier and Reverse; Purchases (filter by supplier and
  month, search); a purchase drawer (lines, VAT, paid, Print labels, Cancel with a reason); New
  purchase (supplier, add one in place, bill number and date, VAT switch, scan or type items,
  pieces and cost with the last cost under it, paid all / part / on credit, Owed after this bill),
  then a review (pieces in, every cost that changes, owed after). The draft stays on the device
  (`hs-purchase-draft`). Labels from a purchase print one per piece.
- New shared pieces: `components/ui/DayInput` (year, month and day in the user's calendar, never in
  the future) and `lib/shop-items` (find an item by scan or name, moved out of Stock so purchases
  can use it).
- Settings → Shop details: *Count supplier VAT in cost price* (Q5), off by default.
- Fixes found on the way: two type errors on the Stock screen (the typecheck had been run against
  the wrong tsconfig; `npm run typecheck` is the real one), and the shell e2e still expected Home
  to be a placeholder.
- `make sample`: Surat Kapada Bhandar and Kathmandu Kurtha Wholesale; four bills over 18 days (paid,
  on credit, part paid), one entered wrongly and cancelled, then entered again; a NPR 10,000 bank
  payment 2 days ago.
- Tests: 16 API tests (supplier rules, stock and cost, VAT and the setting, duplicate bills, cancel
  and cost restore, pay and reverse, bad input, inactive supplier, cross-shop, permissions,
  append-only, query counts), the seed test, 7 draft unit tests and calendar tests, Playwright on 5
  devices: the sample shop's suppliers and a bill, and a purchase part paid by scan, labels, paying
  the rest and cancelling, with screenshots.

## 5. 2C Suppliers and purchases: design (approved 2026-12-08, built; see §4)

### 5.1 What the owner does

1. **Suppliers:** add, edit and deactivate (name, phone, address, PAN). The list shows **what the
   shop owes** each (largest first). A supplier's page: balance, **Pay supplier**, and the
   **statement**: every purchase, payment and cancel with a running balance (BS dates).
2. **New purchase** (`/purchases/new`), copying the supplier's paper bill:
   - supplier, the supplier's bill number and the bill's date (BS);
   - **paid now**: all, part or nothing (on credit), and how (cash, bank, QR). It never touches the
     drawer (Q4);
   - lines by **scan or search** (USB scanner or camera, as on Count): item, pieces, cost per piece
     as printed on the bill (before VAT). The item's last cost is filled in to start with;
   - an item not in the shop yet: *Add product* opens the product editor (opening stock 0), then
     search finds it;
   - the total, then **Review and save**. Like a count, the draft is kept on the device until saved.
3. **Saving** adds the pieces to stock (`PURCHASE` movements) and sets each item's cost to this
   purchase's cost (Q3). It cannot be edited afterwards.
4. **Print labels** from a saved purchase: the Labels screen opens with its items and piece counts.
5. **Cancel** a purchase (Q7) with a reason: its pieces go back out (`CANCEL_REVERSAL` movements)
   and a reversing entry takes its amount off the supplier's balance; it stays in the list, marked
   cancelled, and can be entered again correctly.
6. **Pay supplier** (cash, bank, QR, with a note): brings the balance down. A payment is never
   edited; a wrong one is fixed by a reversing entry.

### 5.2 Data (`apps/purchasing`, plan §7)

- `Supplier`: name, phone, address, `pan_no`, `is_active`. Editable (no money in it).
- `Purchase`: outlet, supplier, `ref_no` (supplier's bill no.), `billed_on` (date),
  `subtotal_npr`, `vat_npr`, `total_npr`, `paid_npr` (0 … total), `status` (`POSTED`, `CANCELLED`), `created_by`,
  `client_uuid` (a retry saves it once), cancel reason, who and when. Append-only apart from the
  cancel fields; RLS; `REVOKE DELETE`.
- `PurchaseLine`: purchase, variant, `qty`, `unit_cost_npr`, `line_total_npr`, `cost_before_npr`
  (the item's cost before this purchase, for 5.4).
- `SupplierLedgerEntry` (append-only, plan §7 `party_ledger_entry` for suppliers): supplier,
  `kind` (`PURCHASE` +, `PAYMENT` −, `CANCEL` −, `REVERSAL`), `amount_npr`, purchase or payment,
  when, who. The balance is the sum, kept on `Supplier.balance_npr` in the same transaction (like
  stock level and movements). 2D reuses the idea for customers.
- `SupplierPayment`: supplier, `amount_npr`, `method`, note, `client_uuid`. A payment made with the
  purchase is one of these too.
- The server adds the purchase up again (rule 1). No DRAFT rows on the server: the draft lives on
  the device.

### 5.3 VAT (Q5): my reading, please confirm

- Each purchase has a switch **"Supplier bill shows VAT"**. When on, the server works out VAT per
  line at the shop's VAT rate (13 %), rounded half-up per line, and keeps the total on the purchase
  (`vat_npr`), so the auditor can see it. Femina's sales VAT setting is not changed by this.
- **Settings → Shop → "Count supplier VAT in cost price"**, off by default. Off: an item's cost is the
  rate before VAT. On: cost per piece = rate + its VAT (half-up per piece).

### 5.4 Rules I propose (please confirm)

- **The same supplier bill twice is refused:** same supplier + same bill number, unless the earlier
  one was cancelled. Typing a bill twice is the commonest mistake.
- **Cancelling puts the old cost back** on an item only if this purchase's cost is still its cost
  (no later purchase or edit changed it).
- **Cancelling may take stock below zero** if the pieces were already sold, as sales can; the screen
  warns first.
- **Paying more than is owed is refused**, so the balance never goes below zero by a payment.
  Cancelling a purchase that was already paid can leave it below zero: shown as "Supplier owes you
  NPR …" (an advance used by the next purchase).
- **Who:** entering and cancelling need `purchases.create`; paying needs `suppliers.pay` (both
  Owner). Costs are on every purchase screen, so they also need `cost_price.view`.

### 5.5 API

`GET/POST /suppliers`, `GET/PATCH /suppliers/{id}`, `GET /suppliers/{id}/ledger`,
`POST /suppliers/{id}/payments`, `GET /purchases` (supplier, BS date range, bill
no.), `POST /purchases` (saves and posts at once, `clientUuid`), `GET /purchases/{id}`,
`POST /purchases/{id}/cancel`. Each with `HasPerm`, a cross-tenant test and a query-count test.

### 5.6 Done when

Suppliers (list with balances, statement, pay) and Purchases (list, new, detail, cancel) screens in light, dark, touch and phone, `en` +
`ne`, BS dates; e2e: enter a purchase part paid by scan, see stock, cost and the balance change,
pay the rest, print its labels, cancel it. `make sample`: two suppliers and a few purchases over the
month, some on credit, one cancelled. Diagrams (ER,
class, DFD, activity, state "Purchase") and a how-it-works page. Plan size: about 4 branches' worth, so 2C is built in
steps (suppliers → purchases → ledger and pay → screens polish), each tested and committed.

