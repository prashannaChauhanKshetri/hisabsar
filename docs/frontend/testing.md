# Testing

## What

| Layer | Tool | Where | Run |
| --- | --- | --- | --- |
| Unit and component | Vitest + Testing Library + jsdom | `src/**/*.test.ts(x)` | `make test` |
| Lint rules | ESLint `RuleTester` | `eslint/*.test.js` | `make test` |
| End to end | Playwright + axe-core, **against the real Django API** | `tests/e2e/*.spec.ts` | `make e2e` (needs `make db-up migrate seed`) |
| Types | `tsc` | everything | `make typecheck` |
| Components | Storybook 10 + a11y addon | `src/components/**/*.stories.tsx` | `make storybook` |

## Why

- **Money and dates are where bugs cost real rupees**, so `lib/money` and `lib/calendar` have the
  densest tests: boundaries (Nepal midnight, Shrawan 1, Chaitra → Baisakh), every day 2023–2029
  round-tripped, and several device time zones.
- **Tests must be able to fail.** The calendar tests were checked by breaking the code on purpose
  (using the device's time zone) and watching them go red.
- **Tests run in UTC, not Nepal time.** Both Vitest and Playwright set the device clock to UTC. A
  forgotten Nepal-time conversion then fails in CI, not at a customer's counter.
- **Screens are checked as people see them.** Playwright renders every screen on seven device profiles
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
| `tablet-touch-dark` | 1024 × 768 | The tablet, dark (3D) |
| `phone-dark` | 390 × 844 | The phone, dark (3D) |

A test asks the device what it is, never its project name: `isTouch()` (has touch) and `isPhone()`
(narrower than 600 px) in `tests/e2e/helpers.ts`. So the dark twins behave like the light ones with no
change to the tests. Only tests meant to run once (on `desktop-light` or `phone`) name a project.

Assertions wait up to 10 s, not Playwright's 5 (`expect.timeout` in `playwright.config.ts`). The
tests use the real API, and a full run on every device keeps it busy while the local database grows
with every run, so a save or a report can take more than 5 s. Before 3D this made a few tests fail
only in full runs.

Screenshots land in `frontend/tests/e2e/screenshots/<project>/<name>.png`. They are not committed and
not pixel-compared yet; look at them after UI changes. Pixel baselines will be generated inside the
official Playwright Docker image, so macOS and CI font rendering match.

Every touch project checks that each visible control in the header, navigation and footer is at least
48 × 48 px. The axe scan fails on any serious or critical WCAG 2.1 AA issue.

The app is served at `http://femina.localhost:5173`. Chromium resolves `*.localhost` itself, so no
hosts-file change is needed.

### Storybook

Every `components/ui` component has stories. The toolbar switches **Theme** (light/dark), **Touch**
(48 px targets) and **Language** (en/ne) through the same per-device settings the app uses, so a
story looks exactly like the component in the app. The a11y panel runs axe on each story. Telemetry
is off. Storybook 11.0.0 was one day old when this was set up, so 10.6.9 is pinned until 11 has a
patch release and has passed pnpm's release-age gate.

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
