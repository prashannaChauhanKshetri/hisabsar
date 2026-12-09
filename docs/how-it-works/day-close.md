# Day close

At the end of the day the owner counts the drawer and checks it against the books. Hisabsar says
what the drawer **should** hold, and asks for a reason when it does not.

## How it works

1. **Open the day** on a counter with the **float**: the cash already in the drawer (e.g. NPR 3,000
   in small notes for change).
2. During the day, record **cash in** (change brought from the bank), **cash out** (money taken home,
   the tailor paid) and **expenses** paid from the drawer (tea, transport), each with a note. An
   expense may also say what it was for (rent, tea and snacks…): see
   [Cash book and expenses](cash-book.md).
3. At any time the Cash page shows **expected cash**:

   ```text
   expected cash = float
                 + cash taken for bills
                 − cash given back (cancels, returns, exchange differences)
                 + cash in − cash out − expenses
   ```

   and the day's **QR total** (QR taken − QR given back), to compare with the Fonepay merchant app.
4. **Close:** count the notes with the denomination counter (NPR 1000, 500, 100, 50, 20, 10, 5, and
   coins as one amount), type the QR total from the merchant app, and see "Short by" or "Over by".
   **Any difference needs a reason** ("Gave NPR 50 too much change"). Then sign off and print the
   80 mm day summary.
5. A closed day is final: the database refuses any change to it, and cash steps sent to it are
   refused (`day_closed`). Bills that arrive after the close count in the next day.

## Why it is built this way

- **Change is already left out.** A bill's cash payment is what the bill cost, not the note the
  customer handed over. So the drawer is counted against what the shop earned, not what passed
  through it.
- **Exchange payments are not money** (ADR 0015), so they are left out; only the cash difference
  counts.
- **A reason for every difference** turns "the drawer is off" into a record the owner can look back
  at. Small, explained differences are normal; unexplained ones repeat.
- **Counting notes one denomination at a time** is how cash is really counted, and it makes typing
  mistakes visible (7 × 500 is easier to check than 3500).
- **The server checks the totals at close.** If bills or refunds arrive while the owner is counting,
  the close is refused with `day_changed` and the figures refresh: count against the latest books.

## Ideas to take away

- **Reconciliation** is comparing two independent records of the same thing (the drawer and the
  books). Neither is trusted alone; the difference is the information.
- **Close periods.** A closed day cannot change, so a report for that day says the same thing next
  year.

## Try it

Cash & Day close. `make sample` closes three weeks of days; three days ago was NPR 50 short, with a
reason. Today is open on R1 and R2. In code: `backend/apps/cashbook/`, `docs/plans/phase-1e-cash.md`.
