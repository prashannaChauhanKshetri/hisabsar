# 0014 — Returns have their own tables

- **Status:** accepted (departs from HISABSAR_PLAN.md §8.3 "Return = new sale with kind=RETURN, negative lines")
- **Date:** 2026-12-04

## Context
The plan stores a return as a bill with negative quantities and amounts. The database already checks that a
bill's amounts are never negative, and every list, total and report of bills would have to remember to
treat the two kinds differently.

## Decision
- `SaleReturn` and `SaleReturnLine` hold returns, with positive amounts, linked to the original bill and its
  lines. Both are append-only.
- `Refund` holds money given back, for a return or a cancelled bill.
- Returns are numbered on the server in their own series (`FEM-R1-8384-R000001`).

## Consequences
- The rule "amounts are never negative" stays in the database.
- Net sales = bills − returns. Reports (1F) and day close (1E) subtract returns and refunds explicitly.
- An exchange is a return plus a new bill.
