# Home: the owner's figures

Home answers the owner's questions at a glance: *How much did we sell? Is it more than before? What
sells, what does not, and what is running out?*

## How it works

One request, `GET /reports/dashboard?firstDay=…&lastDay=…`, returns every figure for the period
(Today, Yesterday, 7 days, This month). The `reports` app has **selectors only**: it reads, never
writes.

- **Sales are counted the way the drawer counts:** bills made in the period, less money given back
  in the period (cancels and returns). So a bill from yesterday cancelled today lowers *today*, as it
  does in Day close. Home, Bills and Day close agree.
- **Compared with the period before** of the same length ("Up 12 % vs yesterday"), with an arrow and
  a word, so the direction is not told by colour alone.
- **Cash and QR** with their shares of the total.
- **Profit** (only for people allowed to see cost prices): sales without VAT, less the cost of what
  was sold, less the same for items brought back. The cost is the one **saved on each bill line
  when it was sold**, so a later change of cost does not rewrite past profit. Items with no cost are
  left out and counted ("2 items have no cost").
- **Sales by day:** at least the last 7 days, as columns, with a table view for exact figures.
- **What sells:** top 5 items by pieces (less pieces brought back or cancelled in the period, as
  money is), and sales by category, size and colour.
- **Busiest hours:** bills by hour of the day.
- **Running low:** items at or below their low-stock level; **out of stock** as a word, not only a
  colour.
- **Not selling:** designs in stock with no sale in 30 days. A design added less than 30 days ago is
  not listed: it has not had its chance yet. A cancelled bill sold nothing. Reports → Slow movers
  gives the whole list, for 30, 60 or 90 days.

The screen refreshes every minute. While another period loads, the last figures stay on screen,
dimmed, and keep their own comparison label, so a figure is never shown under the wrong heading.

## Why it is built this way

- **One request** for the whole screen: one round trip on a slow connection, and all figures from
  the same moment.
- **Counting by when money moved**, not by which bill it belongs to, is what makes the figures agree
  with the drawer. The other choice (subtract a cancel from the day of its bill) changes yesterday's
  figure after yesterday was closed.
- **No colour-only meaning.** The brand's teal and maroon are hard to tell apart for people with
  colour-blindness, so Cash and QR are written as two figures, not a two-colour bar.

## Ideas to take away

- **Decide what a number means before computing it.** "Sales today" has at least three reasonable
  definitions; pick one, write it down, and use it everywhere.
- **Snapshot what can change.** Cost, price and VAT rate are copied onto each bill line, so history
  stays true when settings change.
- **A query-count test** (`CaptureQueriesContext`) proves the dashboard runs the same number of
  queries whether the shop has 10 or 10,000 bills: no *N+1* query problem.

## Try it

Home after `make sample`: three weeks of bills, the busiest hours around 17:00, two designs that
never sell (PK-204, PT-302) under *Not selling*. Keys T, Y, W, M switch the period on a computer. In
code: `backend/apps/reports/selectors/home.py`, `frontend/src/features/home/`.
