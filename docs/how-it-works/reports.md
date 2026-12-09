# Reports: the figures line by line

Home answers "how is the shop doing?" at a glance. **Reports** answer "show me the figures": for a
chosen period, row by row, with a total, and the same rows as an **Excel file** for the owner's
records and the auditor, or on **A4 paper**.

## The six reports

| Report | One row per | What it shows |
| --- | --- | --- |
| Sales summary | day or month | bills, sales, discounts, returns and cancels, net sales, VAT, average bill; a chart of net sales |
| Items sold | design, size, colour or category | pieces sold, pieces back, net pieces, net sales, share; profit for those who may see costs |
| Payment methods | day or month | cash, QR and credit on bills, what was given back, credit received; money in |
| Slow movers | design | designs in stock that sold nothing for 30, 60 or 90 days, the longest unsold first |
| Stock value | design, size, colour or category | today's pieces in stock, at cost and at selling price |
| Purchases by supplier | supplier | supplier bills in the period, what was paid, and what is owed now |

Stock value and Purchases by supplier are made of cost prices, so they are listed only for people
with `cost_price.view`, and the server refuses them to anyone else (403). Items sold and Slow movers
show their cost columns only to the same people.

## How it works

- **One read per report:** `GET /reports/{name}?…`, plus `GET /reports/{name}:export?…` for its
  Excel file. The `reports` app has **selectors** and reads; its one write is the audit entry
  for each file downloaded (below). Each report runs a
  fixed number of queries, whatever the number of bills, days or designs (a test checks it).
- **Counted as the drawer counts it (Q14).** Money is bills made in the period, less money given
  back in the period. A Kartik bill returned in Mangsir lowers Mangsir, not Kartik. Pieces follow
  the same rule: sold on bills of the period, less pieces brought back in the period, less the
  pieces of bills cancelled in the period. So a month's report never changes once the month is over,
  and every figure agrees with Home and Day close for the same days.
- **Days and months are Nepal days and BS months** (or AD, if the shop shows AD dates). The fiscal
  year runs Shrawan to Ashadh, so "This fiscal year, by month" gives up to 12 rows. A period is at
  most 366 days, the longest fiscal year.
- **The server adds up.** The total row comes from the server, never from adding the rows in the
  browser, so the screen, the paper and the file show the same total.
- **Today's stock only.** Stock value and Slow movers count what is on hand now, in active designs,
  pieces above zero, as Home does. Costs change (the latest cost replaces the last), and a past day's
  cost is not kept, so there is no stock value "as on" an earlier date.
- **Slow movers** start from Home's rule: in stock, nothing sold in the chosen days, and a design
  added within those days is left out because it has not had its chance yet. A cancelled bill sold
  nothing, so it no longer keeps a design off the list (this also changed Home).
- **Purchases** count on the date printed on the supplier's bill. Cancelled purchases are left out.
  A payment counts on the day it was paid, unless it was reversed. A supplier paid in the period
  but not billed in it still has a row, so the period's payments are all there.

### The Excel file

Made on the server with **openpyxl** and returned straight away. There is no background job: a shop
of Femina's size has a few thousand rows a year, well under a second.

- A title (shop and report), the period, and when the file was made.
- Headings in the user's language (English or Nepali), the heading row frozen, filters on.
- **Money as whole-number cells** with the Nepali grouping as the cell format (`1,25,000`), so Excel
  can still add them up. The total row is a `SUM` formula, not a typed number.
- Rows by day or month carry the BS day or month as text and the AD date in the next column, so
  Excel can sort and filter by date.
- Text that starts with `=` (a design named "=HYPERLINK(…)") is written as text, never as a formula.
  This is *formula injection*, a known way to attack whoever opens the file.
- Named for the shop, the report and the BS days: `femina-sales-summary-2083-08-01_2083-08-23.xlsx`.
- **Written to the audit log** (Phase 3A): `report.downloaded`, with the file name, the days, the
  language and who. A file takes the shop's figures out of the shop, so plan §10.2 lists exports
  among what is audited. The cash book's files are recorded the same way. A refused download (a bad
  period, no permission) records nothing.

### On screen

The list of reports sits beside the report on a laptop, and becomes a select on a tablet or a phone,
so the table keeps its columns. Above the table is one row of controls: the period, then *rows by
day or month*, *group by*, or *not sold for*, then **Excel** (Ctrl+E) and **Print** (Ctrl+P, A4 on
its side). The address keeps every choice (`/reports?report=items&period=year&group=size`), so a
report can be bookmarked. On a phone each row is a card with one large figure, and the total comes
first. Columns a narrow screen leaves out are still on the paper and in the file.

## Why it is built this way

- **Counting by when money moved**, not by the bill it belongs to, is the only way a closed month
  stays closed. Otherwise a return in Mangsir would rewrite Kartik after its books were handed over.
- **The same rules as Home**, through the same selectors (`item_flows`, `in_stock`,
  `slow_levels`). Two screens that count the same thing in two ways would disagree sooner or later.
- **Excel straight away rather than a job queue:** simpler, and fast enough at this size. The plan
  keeps the job queue for when a report gets slow.
- **Cost prices are a permission, not a role name.** The same check (`cost_price.view`) hides profit
  on Home, cost columns here, and the Suppliers screens.

## Ideas to take away

- **A report is a promise about definitions.** Write down what each column counts, and in which
  period, under the table (each report does), and keep the code to one definition.
- **Let the file stay alive.** Numbers as numbers and totals as formulas let the auditor work in the
  file; text that only looks like numbers forces them to retype it.
- **Never trust a cell.** Anything a user typed (a design's name) can become a formula in a
  spreadsheet, so it is written as text.

## Try it

After `make sample`, open **Reports**:
- Sales summary → *This fiscal year*: one row per BS month.
- Items sold → *Group by: Size*: the sizes, M first.
- Slow movers: PK-204 and PT-302.
- Press Ctrl+E for the file.

In code: `backend/apps/reports/selectors/` (`tables.py`, `stock.py`, `purchases.py`),
`backend/apps/reports/exports.py`, `frontend/src/features/reports/`, and the period picker, table,
Excel and print shared with the cash book in `frontend/src/components/report/`.
