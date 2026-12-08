# The life of a kurtha: how a piece gets into stock and out again

Follow one kurtha, *IK-103, M, maroon*, from the day the shop gets it to the day it is sold.
Every step that changes the number of pieces writes one line in the **stock ledger**
(`StockMovement`). Nothing else changes stock.

## The two things the books keep

```text
 StockMovement (the ledger, never edited)            StockLevel (the total, kept in step)
 ┌──────────────┬────────┬───────┬──────────────┐    ┌───────────────────────────┐
 │ when         │ kind   │ change│ why          │    │ IK-103 · M · maroon  = 4  │
 │ 1 Mangsir    │ OPENING│   +5  │ new product  │    └───────────────────────────┘
 │ 3 Mangsir    │ SALE   │   −1  │ bill …000125 │      4 = 5 − 1 + 1 − 1
 │ 4 Mangsir    │ RETURN │   +1  │ return …     │
 │ 9 Mangsir    │ ADJUST │   −1  │ Damaged      │
 └──────────────┴────────┴───────┴──────────────┘
```

- **The ledger** says *why* the number is what it is. Each row has the kind, the change (+ in,
  − out), who, when, the cost of one piece at that moment, and what caused it (the bill, the
  return, the count).
- **The level** is the sum of the ledger for each item in each shop. It is stored so the Stock screen
  does not add up thousands of rows each time. `record_movement` writes both in one transaction, so
  they can never disagree.

## 1. The kurtha becomes an item

A design is a **product** (IK-103, "Indigo Anarkali"). Each size × colour is a **variant**: that is
what has a barcode, a price, a cost and a stock number. "IK-103 in M, maroon" is one variant.

## 2. Ways pieces come **in**

| How | Where in the app | Ledger kind | Notes |
| --- | --- | --- | --- |
| A new product, or a new size or colour | Products → Add product: the grid of sizes × colours has an *opening stock* column | `OPENING` | Only when the item is created. |
| Many products at once | Products → Import (Excel / CSV) | `OPENING` | Shows the problems first, then saves all or nothing. |
| **Bought from a supplier** | Purchases → New purchase | `PURCHASE` | Pieces in, and the item's cost becomes this purchase's cost. See [purchases](purchases.md). |
| A customer brings it back | Bills → a bill → Return | `RETURN` | Goes back on the shelf. |
| A bill is cancelled | Bills → a bill → Cancel | `CANCEL_REVERSAL` | Every piece on that bill comes back; the bill keeps its number. |
| A missing piece turns up | Stock → Correct → *Found* | `ADJUSTMENT` | Reason required. |
| A shelf count finds more | Stock → Count stock → Post | `COUNT_CORRECTION` | Only the difference is added. |

Before purchases (2C), **an item that already existed got more pieces only by Found or a count**.
Now buying 10 more of IK-103 says "bought from Surat Kapada Bhandar, bill SK-2290", not "found", and
the supplier's account shows what is owed for it.

## 3. The tag

Every variant gets an **8-digit barcode** when it is created (from `BarcodeSequence`, unique in the
shop, never reused). Labels → print tags. *Print labels* on a purchase prints exactly the
pieces that arrived, one label each. See [scanning](scanning.md).

## 4. Ways pieces go **out**

| How | Where | Ledger kind |
| --- | --- | --- |
| **Sold** | Sell: scan the tag, take payment | `SALE` |
| Damaged, lost, given away | Stock → Correct → *Damaged / Lost / Other* | `ADJUSTMENT` |
| A shelf count finds fewer | Stock → Count stock | `COUNT_CORRECTION` |
| A purchase entered wrongly is cancelled | Purchases → a purchase → Cancel | `CANCEL_REVERSAL` |

**Selling with no internet:** the counter saves the bill on the device first (see
[offline selling](offline-selling.md)). The `SALE` movement is written when the bill reaches the
server, maybe minutes later. If the books said 0 but the customer is holding the kurtha, the sale
still goes through and the stock shows −1 (*below zero*). The counter never refuses a customer
because the books are wrong; a count fixes the books later.

## 5. Cost, and why it is copied onto each movement

The variant has one **cost** (what one piece cost the shop). Every movement, and every bill line,
copies the cost of the moment (`unit_cost_npr`). Home's profit uses the cost kept on the bill line,
not today's cost: if the
next batch costs more, last month's profit does not change. With purchases, the newest purchase
sets the cost (decision Q3); supplier VAT is left out of the cost unless the shop turns on a setting
(Q5).

## 6. Seeing the whole story

Stock → an item → **History**: every movement, newest first, with the **balance after each one**.
It is worked out backwards from the stock now (`lib/stock-balance.ts`), because past rows never
change.

## Why it is built this way

- **One ledger for every reason.** Sales, purchases, returns, counts: all write the same kind of row,
  so "how many do we have and why" has one answer, in one place.
- **Never edit, add a correction.** A typo in a purchase is fixed by cancelling it (pieces out) and
  entering it again (pieces in). Both stay visible: see [append-only](append-only.md).
- **Movements say where they came from** (`source_type`, `source_id`), so every row can be traced to
  the bill, the return or the count behind it.

## Ideas to take away

- **Event sourcing, lightly.** The ledger is a list of events; the stock number is derived from it.
  Keep the events and you can always rebuild or explain the number.
- **Perpetual inventory.** The books are updated with every sale and purchase, not once a year. A
  count checks them ([stock](stock.md)).
- **Cost at the moment** (here, the *latest cost* method). Other shops use *average cost* or *FIFO*
  (first in, first out). Copying the cost onto each movement keeps past profit stable whichever you
  choose.

## Try it

After `make sample`: Stock → search `IK-103` → History. You will see its opening stock a month ago,
sales, the stained piece taken out 12 days ago, and the balance after each.

In code: `backend/apps/inventory/services.py` (`record_movement`, `record_movements`), where each
kind is written: `catalog/services.py` (OPENING), `sales/services.py` (SALE, RETURN,
CANCEL_REVERSAL), `inventory/services.py` (ADJUSTMENT, COUNT_CORRECTION).
