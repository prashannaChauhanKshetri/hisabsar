# Testing

## What

| Layer | Tool | Where | Run |
| --- | --- | --- | --- |
| Unit and component | Vitest + Testing Library + jsdom | `src/**/*.test.ts(x)` | `make test` |
| Lint rules | ESLint `RuleTester` | `eslint/*.test.js` | `make test` |
| End to end | Playwright + axe-core | `tests/e2e/*.spec.ts` | `make e2e` |
| Types | `tsc` | everything | `make typecheck` |

## Why

- **Money and dates are where bugs cost real rupees**, so `lib/money` and `lib/calendar` have the
  densest tests: boundaries (Nepal midnight, Shrawan 1, Chaitra → Baisakh), every day 2023–2029
  round-tripped, and several device time zones.
- **Tests must be able to fail.** The calendar tests were checked by breaking the code on purpose
  (using the device's time zone) and watching them go red.
- **Tests run in UTC, not Nepal time.** Both Vitest and Playwright set the device clock to UTC. A
  forgotten Nepal-time conversion then fails in CI, not at a customer's counter.
- **Screens are checked as people see them.** Playwright renders every screen on five device profiles
  and saves screenshots for review. It also measures touch targets and runs an accessibility scan.

## How

### Playwright projects (plan §12.14)

| Project | Viewport | Notes |
| --- | --- | --- |
| `desktop-light` | 1440 × 900 | |
| `desktop-dark` | 1440 × 900 | `prefers-color-scheme: dark` |
| `laptop-1366` | 1366 × 768 | The smallest primary laptop |
| `tablet-touch` | 1024 × 768 | `pointer: coarse`, so touch mode turns on by itself |
| `phone` | 390 × 844 | Touch, bottom tabs |

Screenshots land in `frontend/tests/e2e/screenshots/<project>/<name>.png`. They are not committed and
not pixel-compared yet; look at them after UI changes. Pixel baselines will be generated inside the
official Playwright Docker image, so macOS and CI font rendering match.

Every touch project checks that each visible control in the header, navigation and footer is at least
48 × 48 px. The axe scan fails on any serious or critical WCAG 2.1 AA issue.

The app is served at `http://femina.localhost:5173`. Chromium resolves `*.localhost` itself, so no
hosts-file change is needed.

### Writing a test

```ts
// Unit: plain functions, edge cases first.
it('Shrawan 1 starts the new fiscal year', () => {
  expect(fiscalYearOf(nepalTime(2026, 7, 17, 0, 0)).code).toBe('8384');
});

// Component: render inside <Providers env="test"> (no transitions or portals).
render(<Providers env="test"><MoneyText value={125000} /></Providers>);
expect(screen.getByText('NPR 1,25,000')).toBeInTheDocument();
```

Helpers: `nepalTime(y, m, d, h, min)` gives the instant of a Nepal wall-clock time, and
`withDeviceTimeZone(zone, fn)` runs a test as if the device were elsewhere
(`src/test/time-zone.ts`).

## Questions

**Why did the e2e suite catch things the unit tests did not?** Three real cases so far:
- Headless Chromium has no Nepali `Intl` data and printed "December 2, 2026". We now use our own
  month names.
- Typed links built with `createLink` alone rendered `<button>`, not `<a>`.
- The phone search button was 34 px wide in touch mode.

**First run fails with "browser not found".** Run `pnpm --dir frontend exec playwright install
chromium` once.
