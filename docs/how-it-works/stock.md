# Stock: corrections and counts (2B)

The books say how many pieces of each size and colour the shop has. Shelves disagree: a kurtha gets a
stain, a piece goes missing, a tag is scanned twice. The Stock screens show what the books say, and
give two honest ways to set them right.

## The Stock screen

- **Four figures:** pieces in stock (and in how many sizes and colours), value at cost (only for people
  allowed to see costs), running low (and out of stock), and **below zero**.
- **Below zero** is an item sold more than the books had. Hisabsar allows it on purpose: the counter
  must never refuse a sale because the books are wrong. The figure is a button that lists those items,
  so they can be counted.
- **Search** by name, design code or barcode (`/` jumps to it), **category**, and **show** All /
  Running low / Out of stock / Below zero, each with its count.
- **One card per design**, its sizes and colours in the shop's own size order (S, M, L, XL, not
  alphabetical: XL would come before M). A state is an icon and a word (*Low*, *Out*, *Below zero*),
  never only a colour.
- **History** of an item: every movement, newest first, and the **balance after each one**. Since the
  books never change a past movement, the balance can be worked out backwards from what is on hand
  now: the newest row's balance is the stock now; each older row's is that, less the changes after it
  (`lib/stock-balance.ts`).

## Correcting one item

*Correct stock* asks **why**, and the reason decides the direction:

| Reason | Effect | Example |
| --- | --- | --- |
| Damaged | takes out | stained, torn, faded |
| Lost | takes out | missing, not sold |
| Found | puts back | the missing piece turned up |
| Other | either way, **a note is required** | "Given to the tailor as a sample" |

The dialog shows the stock now and after, before saving. On the server (`adjust_stock`):

1. If this `clientUuid` was already saved, return that one (a retry changes nothing).
2. Refuse a change that does not fit the reason (a "damaged" piece cannot add stock), or 0 pieces.
3. Save a `StockAdjustment` (who, what, why, the note) and one `ADJUSTMENT` stock movement with the
   item's current cost, in one transaction.

Nothing is edited. The history shows "Adjustment · Damaged: Torn sleeve · −1".

## Counting a shelf

For when the shelf may not match the books. **Count stock** (`/stock/count`):

1. **Scan every tag.** A USB scanner types the barcode and presses Enter into the box; a phone or
   tablet uses its camera (*Scan*). The same tag again counts one more. A pile counted by hand can be
   set with − / + or typed. Search by name or code adds an item without a tag.
2. **The books are not shown while counting.** A counter who sees "the books say 5" tends to find 5.
   This is called a *blind count*.
3. **Kept on the device** (browser storage) until posted: a reload or a dropped connection loses
   nothing. *Start over* clears it, after asking.
4. **Review differences:** what the books say *now* against what was counted, the items that differ
   first. "2 of 12 differ · +1 · −1".
5. **Post** with a note ("Front shelf"). On the server (`post_count`):
   - the books of the counted items are read **with their rows locked**, so a bill saved at the same
     moment is counted either before or after, never lost;
   - every line is kept: books and counted, even where they matched;
   - a `COUNT_CORRECTION` movement is added for each item that differs (counted − books);
   - **items not counted are left alone.** A count of one shelf does not zero the rest of the shop.
6. **Past counts** list who counted, when, how many items and how many were corrected; each opens with
   its lines.

## Why it is built this way

- **A correction is a new movement, not an edit**, like every ledger in Hisabsar
  ([append-only](append-only.md)). The owner can always see who took out a piece, when and why.
- **Reasons are a short fixed list** so they can be counted later ("12 pieces damaged this year"),
  with *Other* and a note for the rest.
- **A count posts differences, not totals.** If it wrote "M = 5" directly, a sale made between the
  review and the post would be lost. Computing "counted − books" at the moment of posting, with the
  books locked, keeps both the sale and the count.
- **The count screen loads the shop's items once** and looks up scans on the device: the camera
  needs an answer straight away, and a dropped connection does not stop the count.
- **The same `clientUuid` idea as bills:** pressing Post twice, or a retry after a lost answer, saves
  one count.

## Ideas to take away

- **Perpetual inventory vs physical count.** The books are a *perpetual inventory*: updated with every
  sale and purchase. A *physical count* checks it. Shops do *cycle counts*: one shelf at a time, often,
  instead of closing for a full count once a year. Hisabsar's "only what you count is checked" is
  built for cycle counts.
- **Shrinkage** is stock lost to damage, theft or mistakes. Corrections with reasons make it
  visible.
- **Stock value at cost** = pieces × cost price. It is money sitting on shelves, and part of what the
  shop is worth.
- **Allowing negative stock** is a choice: refusing the sale would punish the customer for a
  bookkeeping error. Showing it and counting it is the fix.

## Try it

After `make sample` (on a fresh database: `make db-reset migrate sample`):

- Stock: IK-103 had a stained piece taken out 12 days ago; open its history to see
  "Damaged: Stain on the front".
- Stock → Count stock → Past counts: the Pathani shelf (PT-301), counted 6 days ago: one piece missing
  and one found.
- Count a design yourself: type its code in the box and press Enter, use + for more, then Review.

In code: `backend/apps/inventory/` (services, selectors, API), `frontend/src/features/stock/`,
`frontend/src/components/ui/VariantHistoryDrawer.tsx`. Diagrams: ER §1b, state "Stock count", activity
4c.
