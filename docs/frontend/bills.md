# Bills page

## What

`src/features/bills/`, at `/bills` (milestones 1D.1 and 1D.2 of [Phase 1D](../plans/phase-1d-bills.md)). Every bill the
server has, newest first. Open one to read it, print a copy or cancel it.

| File                          | Does                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------- |
| `BillsScreen.tsx`             | The list by day, with search (bill number), time, payment and cancelled filters |
| `BillDrawer.tsx`              | One bill as it was printed, who sold it, and **Print a copy** (marked COPY)     |
| `CancelBillDialog.tsx`        | Cancel a bill: the reason, its number typed, and how the money goes back       |
| `api.ts`                      | The paged list                                                                  |
| `components/ui/BillPrint.tsx` | The 80 mm bill, shared with Sell: `BillPaper` on screen, `BillPrint` on paper   |

## Why it is built this way

- **The bill on screen is the printed bill.** One layout, so the two can never disagree.
- **Search also finds the number on the customer's paper,** when the bill was given another one later
  ([offline](offline.md)). Two bills can then match one number; opening them shows which is which.
- **Times are Today, Yesterday or one of the last 12 months,** in BS (or AD, if this device shows AD dates).
- **The open bill is in the address** (`/bills?bill=…`), so Back closes it, which people expect on a phone.
- **A cancelled bill stays in the list** with its number and amounts, struck through, and its copies say
  CANCELLED. The server brings the stock back and records the money given back, dated that day. A bill is
  cancelled once, so sending the request again is safe.
- **Cancelling asks for the bill's number to be typed** (plan §12.5 rule 5, Q31), so the wrong bill is
  never cancelled by a slip: the whole number or its last part (`42` for `…-000042`), in either kind of
  digits (`confirm.ts`).
- **The list keeps its search and filters** when you open something else and come back, until logout
  (`lib/remembered-filters.ts`, also on Products, Stock, Customers, Suppliers and Purchases).
- **It needs the internet.** Bills not sent yet are under the sync icon in the top bar.
