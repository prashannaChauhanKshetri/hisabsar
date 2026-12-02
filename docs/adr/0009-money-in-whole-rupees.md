# 0009 — Money is stored and shown in whole rupees (NPR), not paisa

- **Status:** accepted (supersedes "money is integer paisa" in HISABSAR_PLAN.md §7.1, §9, §11, §12.3)
- **Date:** 2026-12-02
- **Decided by:** project owner

## Context
The plan stores every amount as an integer number of paisa (1/100 rupee). Paisa coins are no longer
used in Nepali retail, prices at Femina are whole rupees, and staff never see or type paisa. The owner
chose whole rupees end to end over "paisa inside, rupees on screen".

## Decision
- Every amount is an **integer number of Nepali rupees** in the database (`BigIntegerField`), the API
  and the frontend. Field and variable names end in `_npr` / `Npr` (`total_npr`, `unitPriceNpr`).
- Never floats, never decimals, never paisa.
- **Rounding:** anything computed as a fraction (VAT, percentage discounts) is rounded **per line** to
  the nearest rupee, **half up** (0.5 → 1). Bill totals are sums of already-rounded lines, so a bill
  always adds up exactly as printed.
- **Display:** `NPR 1,25,000` with lakh grouping, in English and Nepali. Digits may be Nepali
  (`NPR १,२५,०००`) when the device's Nepali-digits option is on. Negative amounts (returns):
  `-NPR 500`.

## Consequences
- Simpler for staff, reports and Excel exports: what is stored is what is shown.
- VAT computed per line can differ by up to a rupee per line from VAT computed on the bill total.
  Acceptable now, because bills are printed "not a tax invoice" (plan §1). **Revisit before any IRD
  certification work**, where the VAT rounding rule must follow IRD guidance. Moving to paisa later is a
  multiply-by-100 migration, plus a rename from `_npr` to `_paisa`.
- The lint rules that ban `parseFloat` and `toFixed` stay: whole rupees are still integers.
