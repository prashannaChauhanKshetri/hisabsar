# Bills page

## What

`src/features/bills/`, at `/bills` (milestone 1D.1 of [Phase 1D](../plans/phase-1d-bills.md)). Every bill the
server has, newest first. Open one to read it or print a copy.

| File                          | Does                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------- |
| `BillsScreen.tsx`             | The list by day, with search (bill number), time and payment filters          |
| `BillDrawer.tsx`              | One bill as it was printed, who sold it, and **Print a copy** (marked COPY)   |
| `api.ts`                      | The paged list                                                                |
| `components/ui/BillPrint.tsx` | The 80 mm bill, shared with Sell: `BillPaper` on screen, `BillPrint` on paper |

## Why it is built this way

- **The bill on screen is the printed bill.** One layout, so the two can never disagree.
- **Search also finds the number on the customer's paper,** when the bill was given another one later
  ([offline](offline.md)). Two bills can then match one number; opening them shows which is which.
- **Times are Today, Yesterday or one of the last 12 months,** in BS (or AD, if this device shows AD dates).
- **The open bill is in the address** (`/bills?bill=…`), so Back closes it, which people expect on a phone.
- **It needs the internet.** Bills not sent yet are under the sync icon in the top bar.
