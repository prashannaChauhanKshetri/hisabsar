# Returns and exchanges

## How it works

**Cancel** (Bills → a bill → Cancel): the whole bill is undone. Its money is given back as a
`Refund` (cash or QR), its items come back into stock (`CANCEL_REVERSAL` movements), and the bill
stays in the list, marked cancelled, with its number.

**Return** (Bills → a bill → Return items): some items come back.
- A `SaleReturn` with `SaleReturnLine`s, linked to the original bill and its lines, with **positive**
  amounts and its own number (`FEM-R1-8384-R000001`).
- The money given back is a `Refund`, and the items come back into stock (`RETURN` movements).
- Each line can only be returned up to what was sold on it, less what was already returned
  (`return_too_many`).

**Exchange** (Sell, starting from a bill): a return and a new bill in one step (ADR 0015).
- The new bill keeps its full total. The returned items **pay** for it, up to that total, with a
  payment of kind `EXCHANGE`; the return records a refund of the same kind and amount. They cancel out.
- If the new items cost more, the customer pays the difference in cash or QR. If less, the
  difference goes back in cash or QR as a refund on the return.
- The new bill goes through the outbox like any bill and carries the return with it. The server saves
  both or neither.

## Why it is built this way

- **Returns are not negative bills** (ADR 0014). The plan first stored a return as a bill with
  negative quantities. Then every total, list and report would have to remember which kind it is
  looking at, and the database rule "amounts are never negative" would have to go. Separate tables
  keep both simple: **net sales = bills − returns**.
- **An exchange as a payment** lets every figure stay right without special cases:
  - Day close counts only cash and QR, so the exchange payment and refund (which are not money)
    drop out, and the drawer counts only the difference that really moved.
  - Reports still see a return of NPR 1,000 and a bill of NPR 2,000: net sales NPR 1,000.
- **Taking items back needs the internet** (the original bill may come from another device);
  paying for the new items does not.

## Ideas to take away

- **Model what happened, not a shortcut for it.** "The customer brought back two pieces and took
  one" is a return plus a sale. Storing it that way keeps every later question answerable.
- **Keep invariants in the database.** "Amounts are never negative" is a check constraint; designs
  that would need to break it are a warning sign.

## Try it

`make sample` adds a return, a cancel and an exchange today. Open Bills: the cancelled bill is marked,
the return shows its own number, and Cash & Day close shows only the money that moved. In code:
`backend/apps/sales/services.py` (`return_items`, `cancel_sale`), ADR 0014 and 0015.
