# 0015 — An exchange is a new bill paid partly with returned items

- **Status:** accepted
- **Date:** 2026-12-05

## Context
An exchange takes items back and sells others in one step (plan §8.3). The customer pays or receives only
the difference. Day close must count only the money that really moved, and reports must still see both the
return and the new sale.

## Decision
- The new bill keeps its full total. The returned items pay their value, up to that total, as a payment of a
  new kind, `EXCHANGE`. The return records a refund of the same kind and amount, so the two cancel out.
- When the new items cost less, the rest goes back to the customer in cash or by QR (R2), as a refund on
  the return.
- The new bill goes through the device's outbox like any bill: it is numbered and printed offline, and
  carries the return with it. The server saves the bill and the return together, or refuses both
  (`exchange_invalid`, `exchange_bill_changed`). The return uses the bill's own `clientUuid`, so a retry
  saves nothing twice.
- Cancelling a bill paid partly by exchange gives back its whole total in cash or by QR (R5): the returned
  items were worth that money.

## Consequences
- Day close counts cash and QR only; exchange payments and refunds net to zero.
- Net sales = bills − returns still holds: a 1,000 return and a 2,000 bill make 1,000.
- Taking items back needs the internet (the bill may come from another device); paying for the new items
  does not.
