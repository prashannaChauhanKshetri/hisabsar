# Money and dates

## What

- `frontend/src/lib/money.ts`: `formatNpr(npr)` → `NPR 1,25,000`. The `MoneyText` component
  (`src/components/ui/MoneyText.tsx`) uses it.
- `frontend/src/lib/calendar.ts`: BS ↔ AD conversion, the Nepal date of an instant, months in either
  calendar, the fiscal year, and formatting as BS, AD or both.
- `frontend/src/lib/preferences.ts`: per-device settings: calendar display (`bs` / `ad` / `both`) and
  Nepali digits.

## Why

### Whole rupees, as integers (ADR 0009)

Floats cannot hold money exactly (`0.1 + 0.2 !== 0.3`), so every amount is an integer. The owner chose
whole rupees, not paisa: prices are whole rupees and paisa coins are no longer used. VAT and percentage
discounts round half up, per line, to the rupee. Bill totals are sums of rounded lines, so a printed
bill always adds up.

### Nepal time, not device time (ADR 0008)

A bill made at 00:30 in Nepalgunj belongs to that Nepal day, even if the laptop's clock is set to UTC
or the owner checks reports from abroad. The date library on its own uses the device's zone, so
`calendar.ts` always works out the Nepal date first. Tests run in UTC and in other zones to prove it.

### BS, AD or both

The owner chose to make the calendar a per-device setting. Storage is calendar-neutral (UTC
timestamps). Only display and period boundaries change. The fiscal year is always Nepal's
(Shrawan–Ashadh), because bill numbers depend on it.

## How

```ts
formatNpr(125000)                          // 'NPR 1,25,000'
formatNpr(-500)                            // '-NPR 500'      (returns)
formatNpr(125000, { nepaliDigits: true })  // 'NPR १,२५,०००'
formatNpr(12.5)                            // throws RangeError: money is whole rupees

const billedAt = new Date('2026-12-01T04:57:00Z');                    // 10:42 in Nepal
formatDate(billedAt, 'bs',   { language: 'en' })                    // '2083 Mangsir 15'
formatDate(billedAt, 'ad',   { language: 'en' })                    // '1 Dec 2026'
formatDate(billedAt, 'both', { language: 'en' })                    // '2083 Mangsir 15 (1 Dec 2026)'
formatDate(billedAt, 'bs',   { language: 'ne', nepaliDigits: true }) // '२०८३ मंसिर १५'
formatTime(billedAt)                                                  // '10:42'  (Nepal time)
formatTime(billedAt, { nepaliDigits: true })                          // '१०:४२'

fiscalYearOf(billedAt)      // { label: '2083/84', code: '8384', first: 2026-07-17, last: 2027-07-16 }
monthOf(billedAt, 'bs')     // { first: 2026-11-17, last: 2026-12-15 }   (Mangsir 2083)
monthOf(billedAt, 'ad')     // { first: 2026-12-01, last: 2026-12-31 }
```

In components, use `<MoneyText value={totalNpr} />`. It reads the Nepali-digits preference and uses
tabular figures. Never format money by hand. A count shown on its own (pieces, bills) goes through
`const digits = useDigits(); digits(item.onHand)` from `lib/use-digits`.

Period results are AD calendar dates in Nepal (`{ year, month, day }`), the form report APIs will take.

## Questions

**Why does 1 Dec 2026 have fiscal-year code `8384`, when the plan's example shows `8283`?** Fiscal year
2082/83 ended on 16 July 2026 (the last day of Ashadh 2083). From 17 July 2026 (Shrawan 1, 2083) it is
FY 2083/84. The plan's format is right; its example used the wrong year. A test pins this.

**How far ahead does the BS calendar work?** Until BS 2090 (about AD 2033), the limit of
`nepali-date-converter`. Tracked as Q9 in `docs/questions.md`.

**Are the BS month lengths correct?** Every New Year and Shrawan 1 for 2080–2083 we checked matches,
and every day from 2023 to 2029 converts AD → BS → AD exactly. A full check against the government
calendar is open (Q8).

**Why is Nepali digits separate from language?** Many Nepali-speaking shop staff read Latin digits
faster on bills and screens. The two settings combine freely.

**What about a customer who pays NPR 1,250.50?** That cannot happen: prices, discounts and VAT are
whole rupees after per-line rounding (ADR 0009). An amount input will only accept whole rupees.
