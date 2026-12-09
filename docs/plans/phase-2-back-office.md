# Phase 2 — Back office

Status: **approved** (owner, 2026-12-08). 2A to 2F built (§4).

The owner asked to build every screen before testing by hand and before going online (0c waits).
After Phase 1 these menu items still show "comes in phase 2": **Home, Stock, Purchases, Customers,
Suppliers, Reports**. (Online catalog stays in Phase 4.) Plan §2.1, §12.7.7–12.7.11, §16 Phase 2.

**Exit (plan §16):** Femina's owner closes a full week using only Hisabsar's screens and reports.

## 1. Milestones (one branch each; backend + API + screen + tests + screenshots)

| # | Milestone | Contents |
| --- | --- | --- |
| 2A | **Home (owner's dashboard)** | KPI cards: today's sales (hero), cash vs QR, bills, average bill (a Credit figure comes with 2D: Q1). Sales trend (last 7 / 30 days, BS dates), best sellers with size and colour, low stock, recent bills. BS date range filter. Works on the phone. A `reports` app with selectors only (reads); refunds and cancels are subtracted, so Home agrees with Day close and Bills. |
| 2B | **Stock** | Stock list (search, category, low / out / negative filters), a variant's movement ledger (opening, sales, returns, purchases, adjustments, running balance), adjustment with a reason (damaged, lost, found), **stock count by scanning** (count a shelf, see differences, post corrections). Append-only: corrections are new movements. |
| 2C | **Suppliers and purchases** | Suppliers (name, phone, address, PAN) with a **balance owed** (Q2). Purchase entry: supplier, bill no. and date, lines by scan or search, qty and cost; saving posts `PURCHASE` stock movements and sets the latest cost (Q3). Each purchase is **paid, part paid or on credit**; **Pay supplier** later; supplier ledger (statement). Print labels from a purchase (reuses 1B). Design: §5. |
| 2D | **Customers and credit** | Customers (name, phone); **credit** (Q1): a bill fully or partly unpaid on a named customer, from Sell (offline too); **Receive payment**; customer ledger (statement) and balance; purchase history; a Credit figure on Home. Cash received counts in the drawer, shown apart at Day close (Q8). Details asked when 2D starts. |
| 2E | **Reports** | Sales summary by day / month (BS), by product, size, colour, category; by payment method; slow movers (30 / 60 / 90 days); stock value at cost; purchases by supplier. Each exports to Excel (.xlsx). |
| 2F | **Cash book** | Every cash movement across days (bills in cash, refunds, credit received, cash in/out, expenses) with a running balance; expenses list by category. Supplier payments are listed apart: they never touch the drawer (Q4, Q9). |

Order: 2A → 2B → 2C → 2D → 2E → 2F. Each milestone ends with
`make sample` updated so the screen can be tried by hand with kurtha-only data.

## 2. Decisions

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Customers and credit | **Credit: yes** (owner, 2026-12-08, changed from "customers only" the same day). Built in 2D. |
| Q2 | Buying from suppliers on credit | **Yes: paid, part paid or on credit** (owner, 2026-12-08, changed from "always paid" the same day). Supplier ledger and *Pay supplier*, built in 2C. |
| Q3 | Cost when a design is bought again at a different cost | **Latest cost replaces** the variant's cost (owner, 2026-12-08). |
| Q4 | Paying for a purchase from the counter's drawer | **No: purchases are kept apart from the drawer** (owner, 2026-12-08). A purchase never changes Day close; if notes did leave the drawer, the owner records a cash out on Cash by hand. |
| Q5 | Supplier VAT in the cost price | **Not in the cost by default**: the owner's auditor handles VAT (owner, 2026-12-08). A shop setting can include it (§5.3). |
| Q6 | Bill discount and transport on a purchase | **Neither** (owner, 2026-12-08): the cost per piece is the supplier line's rate. |
| Q7 | A purchase entered wrongly | **Cancel the whole purchase and enter it again** (owner, 2026-12-08). Cancelling takes its pieces back out; the purchase stays, marked cancelled. |
| Q8 | Credit paid back in cash at the counter | **Goes into the drawer, shown as credit** (owner, 2026-12-08): Day close expects it, on its own line "Credit received", apart from sales. QR or bank payments do not touch the drawer. |
| Q9 | Paying a supplier's dues in cash | **Kept apart from the drawer, like Q4** (owner, 2026-12-08). |
| Q10 | Credit limit per customer | **No limits** (owner, 2026-12-08). Hisabsar only shows what each customer owes. |
| Q11 | Old balances from the paper khata | **Start fresh** (owner, 2026-12-08): only credit given in Hisabsar. No opening balances, no import. |
| Q12 | Returning items from a bill given on credit | **Comes off what they owe first** (owner, 2026-12-08); cash or QR goes back only for the part paid beyond that. |
| Q13 | When credit is overdue | **After 30 days** (owner, 2026-12-08), changeable in shop settings. |
| Q18 | Group expenses | **Yes, optional** (owner, 2026-12-09): Rent, Electricity, Staff, Transport, Tea and snacks, Shop supplies, Other. Older ones are "Not grouped". |
| Q19 | Cash left in the drawer at close | **The owner takes or banks it; Hisabsar only shows it** (owner, 2026-12-09), with no bank book. |
| Q20 | Expenses paid outside the drawer | **Recorded on the Expenses tab** (owner, 2026-12-09); they never change Day close. |
| Q21 | An expense entered wrongly | **Reversed with a reason** (owner, 2026-12-09), like supplier payments. |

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
- The menu item is now "Customers" (no credit, Q1 at the time; it becomes "Customers & Credit" in 2D).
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

### 2D Customers and credit (2026-12-08)

- API (`parties` app): `GET|POST /customers` (search by name or phone; show all / owes / overdue;
  owed most first), `GET|PATCH /customers/{id}`, `GET /customers/{id}/ledger`,
  `GET /customers/{id}/bills`, `POST /customers/{id}/payments`,
  `POST /customers/{id}/payments/{pid}/reverse`. Customers come with `/sync/pull`; `/sync/push`
  takes new customers ahead of the bills, and bills with a customer and `CREDIT` payments. Bills
  (list and detail) carry the customer's name, and the detail their phone, for reprints.
- Rules as approved in §6.4 and Q10 to Q13: a name and a phone (one customer per phone; `+977`,
  spaces and dashes are taken off); credit needs a named customer and `sales.credit`; no limit; a
  return comes off the bill's credit first, then money; a cancel takes all its credit off (into
  *paid ahead* if they had paid); receiving more than owed is refused; overdue = owed less the credit
  of the last *N* days, never below 0, with *N* in Settings → Shop details (30 by default, 1 to 365).
- A phone the server already knows, added on another counter while offline, does not make a second
  customer: the counter's id becomes another name for the first one (`CustomerAlias`), so the
  bills that name it reach the right person.
- Receiving at the counter (Cash & Day close → *Receive credit*, F10) works offline through its own
  outbox on the device, sent after the bills and cash steps and idempotent by `clientUuid`, not
  through the cash outbox as §6.3 first said: a payment is the customer's, not the drawer's.
  Online, the dialog asks the server what is owed (the device's copy can lag a sync by a few
  seconds); offline it uses the device's figure. Day close shows *Credit received* in the drawer
  and in the QR check, and *On credit* under the bills, on screen and on the printed summary; the
  day cannot be closed while payments wait to be sent.
- Customers screens: the list (search, All / Owes / Overdue, also from Home with `?show=`); a
  customer's page with the statement (Owed after on each line) and their bills, Receive payment
  (R), Reverse, Edit, Print statement on A4 (Ctrl+P). Printing now has an A4 page as well as the
  80 mm roll.
- Sell: a customer chip (F6) with what they owe as the counter knows it; Credit in checkout, with
  an optional part paid now by cash or QR and "will owe … after this bill"; the bill prints the
  customer and the credit. Held bills keep their customer.
- Bills: the customer in the list, the drawer and reprints; Return and Cancel say what comes off
  what is owed; a return slip prints it apart from money given back; a credit bill cannot be
  exchanged (take the items back, then sell the new ones).
- Home: a Credit card for those with `ledgers.view`: owed in all, how many customers owe, overdue
  (in red), received in the period, and a link to who is overdue or owes.
- Fixes found on the way: the hovered gold button and field errors failed AA contrast (theme
  variables now set them); tabs were below 48 px in touch mode; Home's two bottom card rows touched.
- Not done, for later: a payment received at a counter with no open day counts in no day's
  summary (it is on the statement); an exchange from a credit bill is refused rather than handled.
- `make sample`: six customers; a bill on credit 35 days ago (overdue); credit bills 18, 14, 10 and
  7 days ago (two part paid); a piece returned from a credit bill; paid back by QR and in cash;
  today a part paid in cash at Counter 1. A shop that already has the sample is left alone, so
  load it into a fresh database to see the customers.
- Tests: 14 customer API tests (rules, sync with aliases, returns, cancels, payments and reversals,
  Day close, overdue, cross-shop, permissions, append-only, query counts), dashboard credit, the
  seed test (balances agree with statements), unit tests for credit at checkout, the counter's
  figure, payments offline and the bill's credit, Playwright on 5 devices: customers, and a credit
  bill sold offline to a new customer, one piece returned, the rest received at the counter.

### 2E Reports (2026-12-09)

- API (`reports` app, selectors only): `GET /reports/sales-summary`, `/reports/items`,
  `/reports/payments`, `/reports/slow-movers`, `/reports/stock-value`, `/reports/purchases`, each
  with `:export` for its `.xlsx`. All need `reports.view`. Stock value and purchases also need
  `cost_price.view` (refused without it, and not listed on the screen). Items sold and slow movers
  show their cost columns only with it.
- Owner's answers: Q14 a return or cancel lowers the month it happens in; Q16 staff sales later,
  with the roles; Q17 print too. **Q15 (VAT-registered? the IRD sales and purchase books in the
  auditor's format) is still open**, so those two reports are not built.
- Home changed to match: pieces are now counted as the drawer counts money (sold on bills of the
  period, less pieces brought back or cancelled in the period), and a cancelled bill no longer keeps
  a design off *Not selling*. Bills in a day are those made that day and not cancelled, as before:
  a later cancel lowers that day's bill count, while its money comes off the day of the cancel.
- The screen: the reports listed beside the report from 80em (a laptop), a select on a tablet or a
  phone so the table keeps its columns. One row of controls: the period (Today, This week, This
  month, Last month, This fiscal year, Choose days), then rows by day or month, group by, or not
  sold for 30/60/90 days. Excel (Ctrl+E) and Print on A4, landscape (Ctrl+P). Every choice is kept
  in the address. Phone: one card per row, the total first, the latest day first. Columns a narrow
  screen hides are still on paper and in the file. Loading, offline, error, empty and "period
  cannot be shown" states.
- R1 sales summary has a net sales chart (the shared `BarChart`, also Home's now); the VAT column
  shows only when there was VAT. R2 items sold: a design's row names its code, category and what sold
  of each size and colour (in a line under the name, not a row that opens). R4 slow movers shows
  when each design last sold, or when it was added if it never sold, instead of "first stocked":
  that is Home's rule for new designs. R5 stock value groups by design, size, colour or category.
  R6 purchases also lists a supplier paid in the period but not billed in it, so the period's
  payments are complete; *owed now* is today's.
- Excel is made straight away (openpyxl), not as a Procrastinate job as the main plan said: at this
  size it takes well under a second. Rows by day or month carry BS text and the AD date. Totals are
  `SUM` formulas, money uses the `1,25,000` cell format, and text that starts with `=` stays text.
- Not done, for later: sorting a table by clicking a column (each keeps one order; the Excel file
  sorts and filters); stock value as on a past date (costs of past days are not kept); staff sales
  (Q16); the IRD books (Q15).
- `make sample` has the data for every report (purchases, two slow designs). A database loaded
  before 2D's sample needs a fresh load to show them.
- Tests: 52 in `reports` (each report against Home, months adding up their days, Q14 cancels and
  returns, VAT, profit and cost permissions, Excel in Nepali with formulas and formula injection,
  periods checked, cross-shop, 403 without `reports.view` or `cost_price.view`, query counts),
  periods unit tests, Playwright on 5 devices: each report, its period or grouping, the Excel file
  and print. The slow movers table is also checked with two rows served by the test, since the
  sample's local copy may have none.

### 2F Cash book (2026-12-09)

- API (`cashbook` app): `GET /cash/book` (every counter-day opened in the period, and supplier
  payments apart), `GET /cash/book/{dayId}` (the day's cash steps with a running balance),
  `GET /expenses`, `POST /expenses` (idempotent by `clientUuid`), `POST /expenses/{id}/reverse`, and
  `:export` for the book and the expenses. All need `cash.close_session`.
- Owner's answers: Q18 optional groups (*what for*), Q19 only shown as *left the drawer at close*,
  Q20 expenses outside the drawer on their own tab, Q21 reversed with a reason.
- Data: `Expense` (paid from BANK, QR or OWNER; the app may only set the reversal columns) and a
  `what_for` column on `CashMovement` (expenses only, empty when not grouped). No other change to
  cash days or cash steps.
- The cash book is worked out, not stored: one query for any number of days, each figure a subquery
  over the day's window, as Day close counts it. A closed day shows the expected cash kept when it
  was counted. *Left the drawer* is the count less the next day's float at that counter; the next
  day is the one that counts from this day's close.
- The screen: **Cash & Day close** has three tabs for those who close days (Today, Cash book,
  Expenses); others see Today only. The period picker, table, Excel and print are now shared with
  Reports (`components/report`). A day's row opens its steps; an expense's row opens it, to reverse
  one paid outside the drawer. Add expense is F9, as an expense on Today. Columns a narrow screen
  hides are on paper and in the file (float, cash in and cash out from 100em).
- Not done, for later: a link from a step to its bill (the steps name the bill's number); supplier
  payments are in the Excel file (a second sheet) but not on the printed page. A drawer expense is
  not reversed: its day was counted at close, so it stays as it is.
- `make sample` has drawer expenses (tea, rickshaw, thread and needles not grouped) and expenses
  outside the drawer (rent by bank, the electricity bill by QR, wages from the owner's pocket, one
  reversed).
- Tests: 10 in `test_cash_book.py` (two days checked column by column against Day close, the steps
  and running balance, the open day, expenses by what for and reversal, idempotency and checks, Excel
  in Nepali with two sheets, cross-shop, 403 without `cash.close_session`, periods, query counts,
  append-only for the app) and the sample test; Playwright on 5 devices: the cash book (served rows)
  with a day opened, Excel and print; expenses added, reversed, and the file.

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

## 6. 2D Customers and credit: design (approved 2026-12-08, built; see §4)

### 6.1 What the owner does

- **At the counter (Sell), online or offline:** tap *Customer*, search by name or phone, or add one
  (name and phone). The chip shows what they owe. Pay with **Credit** for all of the bill, or
  **split** with cash or QR (e.g. NPR 2,000 cash, NPR 3,500 credit). The bill prints the customer's
  name and the credit amount. Any bill can name a customer, credit or not, so their purchase
  history builds up.
- **When they pay back:** *Receive payment*, from the customer's page or at the counter (Cash →
  Receive credit payment). Cash goes into that counter's drawer and Day close shows it on its own line,
  **Credit received** (Q8). QR is added to the QR check at Day close, also on its own line. Bank
  never touches the drawer.
- **Customers:** a list, owed most first: *Owes NPR …*, **overdue** in red (part of it older than 30
  days, Q13), or *Settled*. Show *Owes*, *Overdue*, *All*; search by name or phone.
- **A customer's page:** phone, address, note; owed and overdue; the **statement** (every credit
  bill, return, cancel and payment, with Owed after on each line, like the supplier's); their
  bills; Receive payment; Reverse a payment entered wrongly; **Print statement** (A4, to hand over).
- **Home:** a *Credit* figure: owed in total, overdue, received today.

### 6.2 Data (`apps/parties`, plan §7)

- `Customer`: name, phone (unique in the shop), address, note, is_active, `balance_npr` (kept in step
  with the ledger, as for suppliers), `updated_at` so it syncs to the counter.
- `CustomerLedgerEntry` (append-only): kind `CREDIT` (a bill's credit part), `RETURN` (Q12),
  `BILL_CANCELLED`, `PAYMENT`, `PAYMENT_REVERSED`; `amount_npr` (+ owes more, − owes less),
  `balance_after_npr`, links to the sale, return or payment.
- `CustomerPayment`: `client_uuid`, customer, amount, method CASH / QR / BANK, received at, the counter's
  open day for cash, note; reversed at / by / reason.
- `Sale.customer` (nullable) and a new payment method **`CREDIT`** ("Credit"). Both migrations only
  add columns and a choice, so they are backwards-compatible.
- **Overdue** without per-bill bookkeeping: payments clear the oldest credit first, so
  overdue = what they owe − credit given in the last 30 days (never below 0).

### 6.3 Offline

- Customers come to the counter with the catalog (`/sync/pull`), with the balance the server last
  knew. A customer added at the counter while offline is made on the device with its own ID and
  pushed before the bill that names it, through the same outbox, in order.
- No limit to check (Q10), so credit never blocks a bill. The owed amount on the chip is "as last
  synced" plus this device's own unsent bills; the server's ledger is the truth.
- Receiving cash at the counter goes through the cash outbox like cash in / out, so it works offline.

### 6.4 Rules I propose (please confirm)

- **A customer needs a name and a phone number** (unique in the shop): the phone is how the counter
  finds them and how a reminder will reach them later. Address and note are optional.
- **Credit needs a named customer**; the rest of the bill can be cash or QR (split).
- **A return from a credit bill** (Q12) comes off what they owe, up to that bill's credit not
  already taken off and never below 0; the rest goes back as cash or QR, as now.
- **Cancelling a credit bill** takes its credit off the ledger (`BILL_CANCELLED`). If they had
  already paid it, they are **paid ahead** (shown as "Paid ahead NPR …"), used by their next credit,
  as for suppliers.
- **Receiving more than is owed is refused.**
- **Reversing a payment received:** while its day is open, a cash payment also comes off the day's
  expected cash; after the day is closed, the closed day stays as it was (closed days never change)
  and the reversal shows on the statement only.
- **Who:** new codes `customers.manage` (add, edit), `sales.credit` (give credit),
  `payments.receive` (receive, reverse); statements need `ledgers.view`. Owner has all.

### 6.5 API

`GET|POST /customers`, `GET|PATCH /customers/{id}`, `GET /customers/{id}/ledger`,
`GET /customers/{id}/bills`, `POST /customers/{id}/payments`,
`POST /customers/{id}/payments/{pid}/reverse`; customers in `GET /sync/pull`; `POST /sync/push` takes
new customers and bills with a customer and `CREDIT` payments; cash push takes *credit received*;
Day close and Home summaries gain the credit lines. Each with `HasPerm`, a cross-tenant test and a
query-count test.

### 6.6 Done when

Customers (list, page, statement, receive, reverse, print) and Sell (customer chip, Credit and Split
with credit, offline) in light, dark, touch and phone, `en` + `ne`, BS dates; Day close and Home show
credit; e2e: sell on credit offline, sync, see the balance, return one piece (owed goes down),
receive the rest in cash, see it at Day close. `make sample`: six customers with Nepali names, credit
over three weeks, one overdue, one return from a credit bill, payments in cash and QR. Diagrams,
a how-it-works page, plan "As built".

Built in steps, each tested and committed: (1) customers and ledger (backend); (2) credit on bills:
sync, returns, cancels; (3) receiving payments and Day close; (4) Customers screens; (5) Sell;
(6) Home card, sample, docs.

## 7. 2E Reports: design (approved 2026-12-09, built; see §4)

Home (2A) answers "how is the shop doing?" at a glance. **Reports** answer "show me the figures",
for a chosen period, line by line, and hand them over as an Excel file (for the owner's own records
and the auditor). Plan §2.1 (line 70), §12.7.11, API line 403.

### 7.1 What the owner does

- **Reports** in the menu (today a "comes in phase 2" page). One screen, the reports listed on the
  left (a select on the phone), the chosen one on the right. Above it, one row: the **period**
  (Today, This week, This BS month, Last BS month, This fiscal year, or from / to in BS) and, where
  it applies, **group by**. The period is kept in the address, so a report can be bookmarked.
- Each report is a table first (sortable, totals row at the bottom, money right-aligned, tabular
  numbers) and, where it helps, one small chart above it. **Download Excel** (Ctrl+E) gives the
  same rows.
- Works on the phone (cards instead of wide tables), light and dark, `en` and `ne`, BS dates;
  needs the network (a report is a read on the server), and says so when offline.

### 7.2 The reports

| # | Report | Rows | Columns |
| --- | --- | --- | --- |
| R1 | **Sales summary** | each BS day of the period, or each BS month (a fiscal year: Shrawan to Ashadh) | bills, sales, discounts, VAT, given back (returns, cancels), net sales, average bill; total row. Chart: net sales per day or month. |
| R2 | **Items sold** | by design, by size, by colour, or by category (group by) | pieces sold, pieces back, net pieces, net sales, share of sales; with `cost_price.view` also cost and profit. Design rows open to their size × colour. |
| R3 | **Payment methods** | each day or month | cash, QR, credit given, credit received (cash, QR, bank), given back in cash and QR; what came in, in all. |
| R4 | **Slow movers** | designs in stock with no sale for 30, 60 or 90 days (chosen), oldest first | pieces in stock (by size and colour), last sold (BS), days since, first stocked; with `cost_price.view` the value at cost tied up. |
| R5 | **Stock value** | by category, then design | pieces in stock, value at cost, value at selling price. Today's stock only (see 7.4). Needs `cost_price.view`. |
| R6 | **Purchases by supplier** | each supplier with purchases in the period | purchases, pieces, amount (before VAT, VAT, total), paid in the period, owed now. Cancelled purchases left out. |

Staff sales (plan line 70) wait for a second role: with the Owner alone every bill is theirs (Q16).

### 7.3 Excel

- Made on the server with **openpyxl** (already used for the product import), returned straight
  away: `GET /reports/{name}:export?…` gives an `.xlsx` with the same rows the screen shows. A
  shop of Femina's size has at most a few thousand rows a year, so it takes well under a second; the
  plan's background job (Procrastinate) is kept for later, if a report ever gets slow.
- One sheet per report: a title line (shop name, report, period in BS, made at), headings in the
  user's language, a frozen header row, a totals row with SUM formulas, column widths set.
- **Money as whole-number cells** with the Nepali grouping (`1,25,000`) as the cell format, so the
  figures can be added up in Excel; dates as BS text with an AD date column next to it, so Excel can
  sort and filter them.
- File name: `femina-sales-summary-2083-08.xlsx` (shop, report, BS period).

### 7.4 Rules (the same as Home, so the figures agree)

- **Money is counted as the drawer counts it** (2A): bills made in the period, less money given back
  in the period. A return in Mangsir of a Kartik bill lowers Mangsir (Q14).
- **Pieces** sold in the period, less pieces brought back in the period; a cancelled bill's pieces
  are not sold.
- **Profit** = net sales without VAT − cost at the time of sale (as on Home); items with no cost
  are left out and counted ("3 pieces with no cost").
- **Stock value** is today's: costs change (Q3, latest cost replaces), so a value "as on" a past
  date would need the cost of that day, which is not kept. A past date can come later if wanted.
- Periods are Nepal days, both ends included; at most 366 days for daily rows, one fiscal year for
  monthly rows.

### 7.5 API (`apps/reports`, selectors only)

`GET /reports/sales-summary?firstDay&lastDay&by=day|month`, `GET /reports/items?firstDay&lastDay&by=product|size|colour|category`,
`GET /reports/payments?firstDay&lastDay&by=day|month`, `GET /reports/slow-movers?days=30|60|90`,
`GET /reports/stock-value`, `GET /reports/purchases?firstDay&lastDay`, and
`GET /reports/{name}:export?…` for each. All `HasPerm("reports.view")`; cost columns only with
`cost_price.view` (stock value refused without it); each with a cross-tenant test and a query-count
test (one query per section, never per row). Then `make schema` and `make client`.

### 7.6 Questions for the owner

| # | Question | I propose |
| --- | --- | --- |
| Q14 | A return or cancel in a later month: which month does it lower? | **The month it happens** (as Home and Day close already count), so a month's report never changes after the month ends. |
| Q15 | Is Femina VAT-registered, and does the auditor want the IRD **sales book and purchase book** (बिक्री खाता / खरिद खाता) in their format? | If yes, two more reports in 2E, in the format the auditor gives us (I will not guess the format). If not, later. |
| Q16 | Staff sales, while only the Owner uses Hisabsar | **Later**, with the roles. |
| Q17 | Anything besides Excel: a printed A4 copy of a report? | **Print too** (the A4 print from the statements), it is little work. |

### 7.7 Done when

Six reports, each with its Excel file, in light, dark, touch and phone, `en` + `ne`, BS dates,
loading / empty / error states; numbers checked against Home and Day close for the same period
(a test builds bills, returns, a cancel and a purchase, and compares); an e2e that opens each report,
changes the period and downloads the file; `make sample` already has the data; diagrams (DFD
process for reports, sequence for export, use case), a how-it-works page, plan "As built".

Built in steps, each tested and committed: (1) R1 and R3 with the period picker and Excel; (2) R2;
(3) R4 and R5; (4) R6; (5) docs and diagrams.

## 8. 2F Cash book: design (approved 2026-12-09, built; see §4)

Day close (1E) answers "is today's drawer right?". The **Cash book** answers "where did the cash go,
day after day?": every counter-day in a row, what came in and went out of the drawer, what was
counted, what left the drawer at close; the shop's expenses; and, apart, what was paid to
suppliers (they never touch the drawer: Q4, Q9). Plan §2.1 (line 69), §7 cashbook, §12.7.9.

### 8.1 What the owner does

- **Cash & Day close** gets three tabs: **Today** (the screen as it is), **Cash book**, **Expenses**.
  Same period picker as Reports (kept in the address), Excel (Ctrl+E) and Print (Ctrl+P) as Reports.
- **Cash book:** one row per counter-day (BS date, counter), oldest at the top, the open day last:
  opening float, cash on bills, cash given back, credit received in cash, cash in, cash out,
  expenses from the drawer, **expected**, **counted**, **difference** (with its reason), and **left
  the drawer at close** (counted, less the next day's opening float; Q19). Total row for the period.
  A row opens the day: its cash steps in time order with a running "expected in the drawer", and a
  link to that day's bills.
- **Expenses:** every expense in the period, newest first: date, what for (Q18), amount, paid from
  (drawer, or bank / QR / owner's pocket: Q20), note, who entered it. Totals by what for. **Add
  expense** for one paid outside the drawer; one paid from the drawer stays on Today, as now.
- **Paid to suppliers:** a section under the cash book listing supplier payments in the period (date,
  supplier, method, amount), apart from the drawer, so the owner sees all money out in one place.
- Phone: cards, as in Reports. Light and dark, `en` + `ne`, BS dates, loading / empty / offline.

### 8.2 Data (`apps/cashbook`)

- No change to `CashSession` or `CashMovement` (append-only, as built).
- `Expense` (only if Q20 is yes): tenant, client_uuid, day (BS), amount_npr, paid_from (BANK, QR,
  OWNER), what_for (Q18), note, reversed_at / reversed_by / reason. A drawer expense stays a
  `CashMovement` of kind `EXPENSE`; Q18's group is added to it as a new nullable column.
- A wrong expense is **reversed** with a reason (Q21), never edited or deleted; it stays listed,
  struck through, and its amount comes off the totals.

### 8.3 API

`GET /cash/book?firstDay&lastDay` (counter-days and totals), `GET /cash/book/{dayId}` (its steps,
running expected), `GET /expenses?firstDay&lastDay`, `POST /expenses` (Idempotency by
`clientUuid`), `POST /expenses/{id}/reverse`, and `:export` for the book and the expenses. Viewing
needs `cash.close_session` (those who close days); adding an expense outside the drawer needs it
too. Cross-tenant, permission and query-count tests for each.

### 8.4 Questions for the owner

| # | Question | I propose |
| --- | --- | --- |
| Q18 | Group expenses? (C3 said no, for Day close; the plan's 2F says "by category") | **Yes, optional:** Rent, Electricity, Staff, Transport, Tea and snacks, Shop supplies, Other. Old expenses show as "Not grouped". |
| Q19 | What happens to the cash left in the drawer at close? | **Owner takes or banks it; Hisabsar only shows it** ("left the drawer at close"), with no bank book. |
| Q20 | Record expenses paid outside the drawer (rent by bank, a bill paid from the owner's pocket)? | **Yes**, on the Expenses tab; they never change Day close. |
| Q21 | An expense entered wrongly | **Reverse it with a reason**, like supplier payments; enter it again if needed. |

### 8.5 Done when

Cash book and Expenses screens with Excel and print; a test builds two days with cash bills, a
refund, credit received, cash in / out, a drawer expense and an outside expense, closes both, and
checks every column against Day close; e2e on 5 devices; `make sample` has expenses of each kind;
diagrams (DFD process 7, sequence, state for an expense), a how-it-works page, plan "As built".
