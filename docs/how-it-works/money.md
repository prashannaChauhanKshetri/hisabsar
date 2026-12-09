# Money in whole rupees

## How it works

- **Every amount is a whole number of rupees** (NPR), stored as a `BigIntegerField` whose name ends
  in `_npr` (`total_npr`, `price_npr`). In the API and the frontend the names end in `Npr`. No
  floats, no decimals, no paisa (ADR 0009).
- **Shown as `NPR 1,25,000`**, with Nepali grouping (lakh, crore), by `formatNpr` and `MoneyText`
  in the app. With *Nepali digits* on: `NPR १,२५,०००`.
- **Rounding happens per line, half up** (0.5 → 1). A 10 % discount on NPR 1,245 is 124.5 → 125.
  VAT is rounded the same way, line by line.
- **A discount on the whole bill is spread over the lines** in proportion to their value, by
  `spread()` (`apps/sales/pricing.py`). Each share is rounded down, and the rupees left over go one at a
  time to the lines with the largest remainders. The shares always add up to the discount exactly.
- **The bill total is the sum of its lines.** So a printed bill always adds up, line by line.
- **The server computes every bill again** (`compute_bill`) from the items, prices, discounts and
  VAT setting, and refuses a bill whose totals differ (`totals_mismatch`). The device's maths
  (`lib/bill-maths.ts`) follows the same rules, and both are tested against the same examples
  (`shared/bill-fixtures.json`).

## Why it is built this way

- **Floats cannot hold money.** `0.1 + 0.2` is `0.30000000000000004` in JavaScript and Python. Sums
  of floats drift; integers never do.
- **Whole rupees, not paisa:** paisa are no longer used in Nepali shops, Femina's prices are whole
  rupees, and the owner chose that what is stored is what is shown. The price is that VAT computed
  per line can differ by up to a rupee per line from VAT on the total. That is fine while bills say
  "not a tax invoice"; it must be revisited before IRD certification (ADR 0009).
- **Rounding per line** means every line on paper is exact, and the total is their sum. Rounding only
  the total would print lines that do not add up to it.
- **Never trust the client's total.** A changed browser could send any number. The server's maths is
  the bill.

## Ideas to take away

- **Choose the smallest unit you will ever need, and store integers of it.** Banks store cents;
  Hisabsar stores rupees.
- **Splitting money fairly is an algorithm, not a division.** NPR 100 over three equal lines is
  34 + 33 + 33, not 33.33 × 3. The *largest remainder* method gives each line its fair share and
  hands out the leftover rupees one by one.
- **Same rules, two languages, one set of examples.** The device (TypeScript) and the server
  (Python) both run the shared fixtures in their tests, so they cannot drift apart unnoticed.

## Try it

On Sell, add three items and give 10 % off the bill: each line shows its share, and the lines add up
to the total exactly. In code: `apps/sales/pricing.py`, `frontend/src/lib/bill-maths.ts`,
`frontend/src/lib/money.ts`.
