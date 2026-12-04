# 1D: bills, cancelling, returns and exchanges

**Approved.** Milestone 1D of [Phase 1](phase-1.md).

## Steps

| Step | Branch | Contents |
| --- | --- | --- |
| 1D.1 **(built)** | `feat/bills-list` | The Bills page: newest first, search by bill number, filter by today, yesterday or a month (BS), and by payment. A bill opens with its items, payments and who made it. **Reprint**, marked COPY. |
| 1D.2 **(built)** | `feat/bill-cancel` | **Cancel** with a reason. The bill keeps its number and stays in the list, marked Cancelled (with a filter for them); its stock comes back through new stock entries. |
| 1D.3 | `feat/returns` | **Return** chosen items from a bill, and **exchange** them for others in one step. Never more than was sold, counting earlier returns. A return has its own printed slip. |

Money and stock entries are never edited or deleted: cancelling and returning add new entries (plan §8.3).

## Decisions by the owner (2026-12-04)

| # | Question | Decision |
| --- | --- | --- |
| R1 | How long after buying may a customer return or exchange? | **No fixed limit:** the screen shows how many days ago it was sold, and the owner decides. |
| R2 | How is money given back? | **Cash, or QR:** the owner sends it from their own payment app and ticks "sent". |
| R3 | When may a bill be cancelled? | **Any time.** Cancelling an old bill changes that day's sales total. |
| R4 | A returned item is damaged. Does it go back into stock? | **Chosen for each item.** It goes back unless it is marked damaged. |

## Rules that follow from these and earlier decisions

- **A cancelled bill's stock and refund are recorded on the day it is cancelled,** whatever day it was sold:
  that is when the items and the money move.
- **The refund is what the customer paid** for that item, after its discounts, never the list price.
- **Returns, cancelling and the Bills page need the internet:** they need the original bill, which may have
  been made on another device. Selling still works offline.
- **Returns are numbered in their own series,** `FEM-R1-8384-R000001`. In the sales series, a return would
  take a number that an offline counter is about to print.
