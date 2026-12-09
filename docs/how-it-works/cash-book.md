# Cash book and expenses

Day close answers *is today's drawer right?* The **cash book** answers *where did the cash go, day
after day?*, and the **Expenses** tab answers *what did the shop spend, and on what?* Both are tabs on
**Cash & Day close**, beside *Today*, for those who may close days (`cash.close_session`).

## How it works

### The cash book

1. Choose a period, as on Reports (Today, Last 7 days, This month, Last month, This fiscal year, or
   chosen days). It stays in the address, so the page can be bookmarked.
2. Each row is **one day at one counter**: the opening float, cash on bills, cash given back, credit
   received in cash, cash in, cash out, expenses from the drawer, **expected**, **counted**,
   **difference** (with its reason), and **left the drawer at close**:

   ```text
   left the drawer at close = counted at close − the next day's opening float (same counter)
   ```

   That is what the owner took home or banked. Hisabsar only shows it; there is no bank book (Q19).
   It stays blank until the counter opens again.
3. A row **opens** into the day's cash in time order: the float, each cash bill by its number, each
   amount given back, credit paid back in cash, cash in, cash out and expenses, with what the drawer
   should hold after each step, and the count at the end.
4. Under the days, **Paid to suppliers** lists supplier payments in the period. They never come from
   the drawer (Q4, Q9), so they are listed apart, but the owner sees all money out on one page.

### Expenses

- An expense **paid from the drawer** is entered on *Today* (F9), as before. It now may say **what
  for**: Rent, Electricity, Staff, Transport, Tea and snacks, Shop supplies or Other. Leaving it
  empty is fine: it shows as *Not grouped*, like every expense entered before 2F (Q18).
- An expense **paid outside the drawer** (rent by bank, the electricity bill by QR, wages from the
  owner's pocket) is added on the *Expenses* tab with **Add expense** (F9). It never changes Day
  close (Q20).
- The tab lists both kinds, newest first, with totals **by what for** (largest first), and how much
  came from the drawer and from outside it.
- An expense outside the drawer entered wrongly is **reversed with a reason** (Q21). It stays listed,
  struck through, and leaves every total. One from the drawer was counted at its day's close, so it
  stays as it is.

Both tabs print on A4 and export to Excel (Ctrl+E). The cash book's file has a second sheet for the
supplier payments.

## Why it is built this way

- **The cash book has no table of its own.** Each row is a cash day, with its figures summed from
  bills, refunds, credit payments and cash steps, the same way Day close sums them. A second copy of
  the numbers could drift; a sum cannot.
- **One query for any number of days.** Each figure is a subquery over the day's own window (from
  the moment the counter's previous day closed to this day's close), so thirty days cost as much as
  one. A test checks the query count does not grow.
- **A closed day keeps what it expected when it was counted.** The difference was measured against
  that, so the book shows the same figure the owner signed.
- **The next day is found exactly.** A day *counts from* the moment its counter's previous day
  closed, so the day after is the one whose `counts_from` equals this day's `closed_at`. No guessing
  by dates, which fails when two days open in the same minute.
- **Two kinds of expense, kept apart in the data, together on screen.** A drawer expense must stay a
  cash step: Day close counts it, and it can be entered offline. An expense outside the drawer has
  nothing to do with any counter, so it is its own record (`Expense`), entered online.
- **Reversed, never deleted.** The app may only set the three reversal columns of an expense; the
  database refuses any other change, as for supplier and customer payments.

## Ideas to take away

- **Derive, do not copy.** When a figure can be summed from records that never change, sum it when
  asked; store it only when it must be frozen (the count and the expected cash at close).
- **Link by the thing that defines the order.** "The next day" is defined by when the previous one
  closed, so look it up by that, not by a date that may tie.
- **Optional grouping ages well.** Making *what for* optional let older expenses keep their place
  (*Not grouped*) without a migration that invents a group for them.

## Try it

After a fresh `make sample` (ask before resetting a database with your own data), open **Cash & Day
close**:
- *Cash book*, *This month*: three weeks of days, one 50 short with its reason. Open a day to see its
  cash step by step.
- *Expenses*, *This month*: tea each day, rickshaw fare, thread and needles (not grouped), rent by
  bank, the electricity bill by QR, wages from the owner's pocket, and one typed as 900 for 9,000,
  reversed.

In code: `backend/apps/cashbook/selectors.py` (`cash_book`, `book_day`, `expenses`),
`backend/apps/cashbook/services.py` (`add_expense`, `reverse_expense`),
`frontend/src/features/cash/CashBook.tsx` and `ExpensesTab.tsx`, and the shared report pieces in
`frontend/src/components/report/`.
