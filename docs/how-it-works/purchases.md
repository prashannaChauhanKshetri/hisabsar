# Suppliers and purchases (2C)

Femina buys kurtha from wholesalers, some in Nepalgunj, some in Kathmandu. A wholesaler hands over a
bill: so many pieces of each design, at so much each, perhaps with VAT, and the shop pays all of it,
part of it, or nothing yet. Purchases put that bill into Hisabsar. The pieces go into stock, each
item gets its new cost, and the supplier's account shows what the shop still owes.

## The screens

- **Suppliers** (in the menu; on a phone under More): everyone the shop buys from, the ones owed most at the top. Each
  shows **You owe NPR …**, **Owes you NPR …** (paid more than was owed), or **Settled**. Show
  *Active*, *With a balance* or *All*.
- **A supplier's page:** phone, address and PAN, then the **statement**: every bill, payment,
  cancel and reversal, newest first, each with **Owed after**. It reads like a bank passbook.
- **Purchases:** every supplier bill entered, newest first. Filter by supplier or month, or search
  by bill number or supplier. Open one to see its lines, print its labels, or cancel it.
- **New purchase:** three cards.
  1. *Supplier's bill:* the supplier (or *Add a new supplier* right there), the bill number and date
     as printed on the paper, and whether the bill shows VAT.
  2. *Items:* scan a tag or type a name or code, as on the Sell screen. Each line has **pieces** and
     **cost each**, with the item's last cost under it to compare.
  3. *Payment:* the total, **Paid now** (*All*, *Part* or *On credit*), how it was paid (cash, bank
     or QR), and **Owed after this bill**.

  *Review and save* shows one last summary before anything is saved: pieces going into stock, every
  cost that will change (old → new), and what will be owed.

## What saving does

All in one transaction (`post_purchase` in `backend/apps/purchasing/services.py`). Either all of it
happens or none of it:

1. **Checks.** The supplier is active, there is at least one line, the date is not in the future,
   and paid is between 0 and the total. **The same bill number from the same supplier cannot be
   entered twice** (case ignored) while the first is still posted: you get *"This supplier's bill was
   already entered. Check the bill number."*
2. **Locks** the supplier, then the items, then their stock rows, always in that order, so two
   people saving at once wait for each other instead of deadlocking.
3. **Adds it up again on the server.** Line total = pieces × cost. VAT is worked out **per line**,
   rounded half up, at the shop's VAT rate (see [money](money.md)).
4. **Stock in:** one `PURCHASE` movement per line, in the same ledger as sales and counts (see
   [the life of a kurtha](life-of-a-kurtha.md)).
5. **The item's cost becomes this bill's cost** (decision Q3, "latest cost"). The line keeps both the
   cost it set and the cost before, for a cancel later.
6. **The supplier's account:** a `PURCHASE` entry for the total. If something was paid now, a payment
   and a `PAYMENT` entry for it too. Each entry keeps the balance after it.

The draft is kept **on the device** (in the browser's storage) until it is saved, so a reload, a
dropped connection or a phone call in the middle loses nothing. It is not offline-first like Sell,
though: saving needs the server, because a purchase changes costs that other screens read.

### VAT on a supplier's bill

If the bill shows VAT, the shop paid it, but it can usually claim it back from the government, so
**VAT is not part of what a piece costs** by default. Costs stay before VAT and the VAT is kept with
the purchase for the auditor. A shop that is not VAT-registered cannot claim it back, so for it VAT
*is* a cost: Settings → Shop details → **Purchases → Count supplier VAT in cost price** (decision Q5). The setting
is copied onto each purchase when it is saved, so turning it on later does not change old bills.

A worked example from the sample shop, bill SK-2231: four lines of 4 pieces at NPR 1,480.

| | Per line, rounded (what Hisabsar does) | Whole bill at once |
| --- | --- | --- |
| VAT on NPR 5,920 | 769.6 → **770** | |
| VAT on 4 lines | 4 × 770 = **NPR 3,080** | 13 % of 23,680 = 3,078.4 → 3,078 |

The two ways differ by NPR 2. Hisabsar rounds per line, as on its own bills, so every line on screen
adds up to the total on screen. If a supplier's paper shows a different VAT, it rounded the other way.

## Paying a supplier

On the supplier's page: **Pay supplier**, the amount (it starts at what is owed), cash, bank or QR,
the date, and a note such as a cheque number. **You cannot pay more than is owed**. To pay ahead, enter
the purchase first.

**Paying a supplier never changes the counter's drawer** (decision Q9). Supplier money usually comes
from the bank or the owner's pocket, not the till. If the notes did come out of the drawer, record a
*cash out* on Cash, so the day close still balances.

A payment entered wrongly is **reversed** with a reason. It stays on the statement, marked reversed,
and a `PAYMENT_REVERSED` entry adds the amount back to what is owed.

## Cancelling a purchase

Entered the wrong design, or the wrong pieces? Open the purchase → **Cancel purchase**, with a
reason. Nothing is deleted (see [append-only](append-only.md)):

- The pieces go back **out** with `CANCEL_REVERSAL` movements. If some were already sold, stock may
  go below zero. That is the truth: the books will be set right when the corrected purchase is entered.
- The total comes off the supplier's balance (`PURCHASE_CANCELLED`). Payments made with it stay, so if
  more was paid than is now owed, the supplier **owes you**.
- **The old cost comes back only if nothing has changed it since.** If the item's cost is still the
  one this bill set, and no later posted purchase bought that item, the cost goes back to what it was
  before. Otherwise the newer cost is left alone, because it is the more recent truth.
- The purchase keeps its place and its bill number, marked *Cancelled: reason*. The same bill number
  can then be entered again correctly.

## Who can do what

Buying shows costs, so it needs two permissions: `purchases.create` and `cost_price.view`. Paying
and reversing need `suppliers.pay`. For now only the Owner exists (ADR 0007), who has all three; the
screens check the permission, never the role.

## Why it is built this way

- **A purchase is a document, not an edit to stock.** "10 pieces in" without a supplier, bill and
  cost is the *Found* correction. With purchases, the history says *bought from Surat Kapada Bhandar,
  bill SK-2290*, and the purchase keeps what each piece cost.
- **The balance is kept twice on purpose.** `Supplier.balance_npr` is what the lists show without
  adding up the whole ledger; `balance_after_npr` on each entry makes the statement. Both change in one
  transaction with the supplier locked, so they cannot disagree.
- **The database itself refuses edits.** Purchase lines and ledger entries cannot be updated or
  deleted at all; on a purchase or a payment, only the cancel or reverse fields can change (PostgreSQL
  column grants). A bug in Python cannot rewrite what was bought.
- **Every save can be sent twice.** The draft carries a `clientUuid` made on the device. If the answer
  is lost and the owner taps *Save* again, the server finds the first purchase and returns it.

## Ideas to take away

- **Accounts payable** is what a business owes its suppliers. Each supplier has a running balance;
  the statement (a *subsidiary ledger*) explains it line by line.
- **Latest cost vs average cost.** Hisabsar takes the newest purchase price as the cost (Q3), which is
  simple and easy to check against the supplier's paper. Many accounting systems use a *weighted
  average*; it smooths prices but is hard to check by hand. Profit on old bills never changes either
  way, because each bill line kept the cost of its moment.
- **Input VAT** is VAT paid on purchases. A VAT-registered business subtracts it from the VAT it
  collects on sales, so it is not a cost. For one that is not registered, it is.
- **Three-way match:** big companies check the order, the goods received and the supplier's bill
  against each other before paying. A small shop does the middle step: the pieces on the bill are the
  pieces scanned in.

## Try it

After `make sample` (on a fresh database: `make db-reset migrate sample`):

- Suppliers: Kathmandu Kurtha Wholesale is owed the most. Open it: a bill entered wrongly 5 days ago
  and cancelled ("Entered the wrong design"), the same bill number entered again, and a bank payment
  2 days ago ("Cheque 004512").
- Purchases → Bill SK-2231: 16 pieces with VAT 13 %, paid in full by bank. Check the VAT per line.
- New purchase: pick a supplier, type a bill number, scan or type `IK-101`, set pieces and cost,
  choose *Part*, then *Review and save*. Open Stock afterwards: the pieces are in, and the item's
  history says *Purchase*.
- Print labels from the purchase: one label for each piece that arrived.
- Cancel it with a reason and watch the statement, the stock and the cost.

In code: `backend/apps/purchasing/` (models, services, selectors, API),
`frontend/src/features/purchasing/`, `frontend/src/components/ui/DayInput.tsx`. Diagrams: ER §1e,
class "Suppliers and purchases", state "Purchase" and "Supplier payment", activity 4d, DFD process 9.
