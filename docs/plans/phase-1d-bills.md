# 1D: bills, cancelling, returns and exchanges

**Approved.** Milestone 1D of [Phase 1](phase-1.md).

## Steps

| Step | Branch | Contents |
| --- | --- | --- |
| 1D.1 **(built)** | `feat/bills-list` | The Bills page: newest first, search by bill number, filter by today, yesterday or a month (BS), and by payment. A bill opens with its items, payments and who made it. **Reprint**, marked COPY. |
| 1D.2 **(built)** | `feat/bill-cancel` | **Cancel** with a reason. The bill keeps its number and stays in the list, marked Cancelled (with a filter for them); its stock comes back through new stock entries. |
| 1D.3 **(built)** | `feat/returns` | **Return** chosen items from a bill. Never more than was sold, counting earlier returns. A return has its own printed slip. |
| 1D.4 **(built)** | `feat/exchange` | **Exchange** items for others in one step. See below and ADR 0015. |

Money and stock entries are never edited or deleted: cancelling and returning add new entries (plan §8.3).

## Decisions by the owner (2026-12-04)

| # | Question | Decision |
| --- | --- | --- |
| R1 | How long after buying may a customer return or exchange? | **No fixed limit:** the screen shows how many days ago it was sold, and the owner decides. |
| R2 | How is money given back? | **Cash, or QR:** the owner sends it from their own payment app and ticks "sent". |
| R3 | When may a bill be cancelled? | **Any time.** Cancelling an old bill changes that day's sales total. |
| R4 | A returned item is damaged. Does it go back into stock? | **Chosen for each item.** It goes back unless it is marked damaged. |
| R5 | A bill made by an exchange is cancelled later. What does the customer get back? | **Its full total, in cash or by QR** (recommended answer, used with the owner's go-ahead on 2026-12-05). |

## Rules that follow from these and earlier decisions

- **A cancelled bill's stock and refund are recorded on the day it is cancelled,** whatever day it was sold:
  that is when the items and the money move.
- **The refund is what the customer paid** for that item, after its discounts, never the list price.
- **Returns, cancelling and the Bills page need the internet:** they need the original bill, which may have
  been made on another device. Selling still works offline.
- **Returns are numbered in their own series,** `FEM-R1-8384-R000001`. In the sales series, a return would
  take a number that an offline counter is about to print.

## 1D.4: exchanges (approved 2026-12-05, built)

**At the counter**

1. Open the bill, press Return items, choose what comes back, then press **Exchange** instead of Take back.
2. The Sell screen opens with "Exchange: NPR 1,000 from FEM-R1-8384-000125" above the cart. Scan or pick the new
   items as usual.
3. Checkout shows the new total, less the returned value, and the difference:
   - new items cost more: the customer pays the difference in cash, by QR or split;
   - new items cost less: the shop gives the difference back, in cash or by QR (R2);
   - the same: nothing to pay.
4. The return and the new bill are saved together, or not at all. Choosing what comes back needs the internet, like returns.

**How the money is recorded**

The new bill keeps its full total. The returned value is recorded as a payment of a new kind, **Exchange**, and as a
refund of the same kind on the return, so the two cancel out. Only the difference counts as cash or QR, so the
day's cash count stays right.

| Example | New bill | Paid by | Given back |
| --- | --- | --- | --- |
| Return 1,000, take 1,500 | 1,500 | Exchange 1,000 + cash 500 | Exchange 1,000 |
| Return 1,000, take 800 | 800 | Exchange 800 | Exchange 800 + cash 200 |

**Cancelling an exchange bill (R5)**

The owner approved building exchanges as proposed, so the recommended answer was used: the customer gets
the bill's full total back, in cash or by QR, because the returned item was already worth that money. Change
it here if the owner decides otherwise.

**Offline:** the new bill is saved in the device's outbox like any bill, so paying works offline once the items
are chosen. The server saves the new bill and the return together, or refuses both.
