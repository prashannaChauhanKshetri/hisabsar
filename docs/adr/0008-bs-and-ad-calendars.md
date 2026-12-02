# 0008 — Dates in BS, AD or both; all date maths in Nepal time

- **Status:** accepted (extends HISABSAR_PLAN.md §12.3 "BS by default, AD in a tooltip")
- **Date:** 2026-12-02
- **Decided by:** project owner (calendar choice), developer (time-zone rule)

## Context
The owner wants every date calculation available in both Bikram Sambat (BS) and Gregorian (AD), with a
choice to show BS only, AD only, or both. Two technical facts shape how:

- `nepali-date-converter` converts a JS `Date` using the **device's local time zone**. A counter laptop
  set to UTC would put a bill made at 05:00 Nepal time on the previous BS day.
- The library's data covers **BS 2000–2090** (about AD 1943–2034).

## Decision
1. **Storage is calendar-neutral.** Timestamps are ISO 8601 UTC instants. A calendar is applied only
   when a date is shown or a period is computed.
2. **"Which day is it" is always decided in Nepal time (Asia/Kathmandu, UTC+05:45)**, never by the
   device clock's zone. `lib/calendar.ts` first finds the Nepal calendar date with `Intl`, then
   converts that to BS. Nepal midnight is 18:15 UTC.
3. **Display setting per device:** `bs` (default), `ad` or `both`. With one calendar shown, the other
   appears in a tooltip. With `both`: `2083 Mangsir 15 (1 Dec 2026)`.
4. **Periods follow the chosen calendar.** "This month" is Mangsir 1–30 in BS, or 1–31 December in AD.
   `monthOf(instant, 'bs' | 'ad')` returns the first and last day as AD calendar dates, for the API.
5. **The fiscal year is always the Nepali fiscal year** (Shrawan 1 to the end of Ashadh), whatever the
   display setting, because bill numbers and statutory periods depend on it.
6. **Digits are a separate setting from language** (plan §16, Phase 3). Nepali UI with Latin digits, or
   English UI with Nepali digits, are both allowed.

## Consequences
- Bills and reports land on the same day on every device, whatever its clock zone. Tests run under
  several foreign device time zones to prove it.
- Before BS 2090 (about 2033) the date library must be updated or replaced. Recorded in
  `docs/questions.md`.
- The plan's example bill `FEM-R1-8283-000124` dated 2026-12-01 is in FY **2083/84**, so its correct
  number is `FEM-R1-8384-…`. The plan's format is right; its example used the wrong year. Fixtures use
  the correct fiscal year.
