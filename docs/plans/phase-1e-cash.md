# 1E: cash and day close

**Approved 2026-12-07.** Milestone 1E of [Phase 1](phase-1.md). Plan §12.7.9 and the `cashbook` model
in plan §6.

## What the owner can do

1. **Open the day** on a counter with the float, the cash already in the drawer.
2. During the day, record **cash in** (e.g. change brought from the bank), **cash out** (e.g. taken home) and
   **expenses** paid from the drawer (tea, transport), each with a note.
3. See at any time how much cash the drawer should hold, and the day's QR total.
4. **Close the day:**
   - count the notes with a **denomination counter**: NPR 1000, 500, 100, 50, 20, 10, 5, and coins as one
     amount;
   - type the QR total from the Fonepay merchant app;
   - see the difference for cash and for QR, and give a reason when there is one;
   - sign off and print an 80 mm **day summary**.
5. Look back at earlier days: each closed day with its summary, which can be printed again.

## The numbers

Expected cash in the drawer = float + cash taken for bills − cash given back (cancels, returns, exchange
differences) + cash in − cash out − expenses.

QR in Hisabsar = QR taken for bills − QR given back. The owner compares it with the merchant app.

Change is already left out: a bill's cash payment is what the bill cost, not the note handed over. Exchange
payments are not money, so they are left out (ADR 0015).

**Which day a bill counts in:** the counter's open day when the bill was made. A refund made from the Bills
page counts in the open day of the bill's own counter. Femina has one counter, so it always counts in today's
day.

## Steps

| Step | Branch | Contents |
| --- | --- | --- |
| 1E.1 **(built)** | `feat/cash-day` | `CashSession` and `CashMovement` (append-only, RLS). Open the day, cash in/out, expenses. The Cash page: the open day with expected cash, QR total, and every movement. |
| 1E.2 **(built)** | `feat/day-close` | Close with the denomination counter, the QR check and the reasons. The printed day summary. The list of earlier days. Diagrams: ER, class, state (open → closed) and activity. |

Permissions: opening and moving cash need `sales.create`; closing needs `cash.close_session`. The Owner has
both. Every endpoint has a cross-tenant test and an idempotency key for writes that move money.

## Decisions by the owner (2026-12-07)

| # | Question | Decision |
| --- | --- | --- |
| C1 | Must the day be open before anyone can sell? | **No.** Selling never waits. Sell shows "Open the day" as a reminder; bills made before opening count in the next day opened. |
| C2 | Without internet, which cash steps work? | **All but closing.** Opening, cash in/out and expenses are saved on the device and sent later, like bills. Closing needs the internet, to count every bill and refund. |
| C3 | How are expenses grouped? | **Not grouped:** an amount and a note. |
| C4 | When does a difference need a reason? | **Any difference**, even NPR 5. |

## How it works offline

- Each cash step (open, cash in, cash out, expense) gets an id on the device and goes into a cash outbox, sent
  after the bills. Sending it again saves nothing twice.
- A day is known by the id it got when it was opened, so cash in/out made offline belong to it even before the
  server has seen it.
- One open day per counter. If two devices open the same counter offline, the second is refused when it
  arrives and shown on the Cash page, with its steps.
- A day counts the counter's bills from the end of the previous day to its own close. A bill that arrives after
  its day closed is counted in the next day, and the day summary says so.

## How closing works (1E.2, built)

- **Close the day** (F8) is on the Cash page for those with `cash.close_session`. It waits, and says why,
  while the device is offline or still has bills or cash steps to send: the server must have them all.
- The owner counts each note and the coins, and types the merchant app's QR total. The difference shows as
  "Short by" or "Over by" once counting starts; any difference needs a reason (C4). Enter moves to the next
  field; only the button (or Ctrl+Enter) closes the day.
- The device sends the expected figures it showed. If a bill or refund arrived while counting, the close is
  refused (`day_changed`) and the figures are refreshed, so nobody signs off numbers they did not see.
- The day keeps the count and the expected figures from that moment. After that it never changes: a database
  trigger refuses it. Bills, cancels and returns hold a shared lock on their counter while they are saved and
  closing holds it alone, so none of them falls between two days.
- After closing, the 80 mm **day summary** opens, ready to print and sign. **Earlier days** lists every closed
  day of the counter, with any difference; each opens its summary, printed again as a COPY.

## Not in 1E

- Expenses paid from the bank (Phase 2, with the cash book).
- More than one open day per counter at once, or handing a drawer over between cashiers (comes with the Cashier role).
- Opening the cash drawer automatically from the printer.
