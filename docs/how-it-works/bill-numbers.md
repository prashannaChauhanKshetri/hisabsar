# Bill numbers

`FEM-R1-8384-000125` = shop prefix `FEM`, counter `R1`, fiscal year 2083/84 written `8384`, and the
125th bill of that counter in that year.

## How it works

- **One series per counter and fiscal year.** R1 and R2 count separately, so two counters never need
  to agree on "the next number" while offline.
- **The device gives the number.** A bill made offline is printed at once, so its number cannot wait
  for the server. Each device keeps its counter in IndexedDB (`lib/offline/bill-numbers.ts`).
- **The series restarts on Shrawan 1**, the first day of the Nepali fiscal year (`fiscal_year_of` on
  the server, the same rule on the device). Dates are in Bikram Sambat.
- **Never below the server.** After each pull, the device keeps the higher of its own counter and the
  server's last number. A device that was wiped or replaced carries on from where the counter was.
- **If two bills still claim the same number** (two devices set to the same counter while both were
  offline), the server saves the second with the next free number, and keeps the printed one in
  `printed_bill_no`. The device is told, and asks for a reprint. The server takes the counter's row
  lock (`BillSequence`, `select_for_update`) while it numbers a bill, so two pushes at the same
  moment cannot take the same number.
- **A cancelled bill keeps its number.** Gaps would look like hidden bills.
- **Returns have their own series:** `FEM-R1-8384-R000001`, numbered by the server.

## Why it is built this way

- **No gaps, no duplicates, works offline:** the three goals pull against each other. Per-counter
  series and a server high-water mark satisfy all three in practice. The rare clash (two devices on
  one counter) is caught and fixed on the server, with a record of what was printed.
- **Tax offices expect continuous series per fiscal year.** Resetting on Shrawan 1 matches the
  Nepali fiscal year, not January.

## Ideas to take away

- **Partition the problem.** A single global counter needs one place to ask; a counter per device
  needs none. Choose keys so each writer owns its own sequence.
- **When you cannot prevent a conflict, detect it and keep both truths:** the number in the books and
  the number on the paper.

## Try it

Make a bill on Sell and look at its number; open Bills and find it. Settings → Device shows which
counter this device is. In code: `frontend/src/lib/offline/bill-numbers.ts`,
`backend/apps/sales/services.py` (look for `printed_bill_no`), `apps/core/bsdate.py`.
