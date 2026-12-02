# Phase 0a — Frontend foundations

Status: **built 2026-12-02** (steps 1–12 on `main`). Approved with D1–D6 as recommended, plus one
scope change:
**Owner role only for now** (ADR 0007). The mock API has one user, the owner, with 2FA. Cashier and
Manager come later as extra permission sets; the UI checks permission codes, never role names.
Scope: the frontend half of Phase 0 in `docs/HISABSAR_PLAN.md` §16. The backend, infra and deploy half
(Django, RLS, Compose, Caddy, Lightsail) gets its own plan, `phase-0-backend.md`, after this one.

## 1. Goal and exit criterion

A cashier or owner can open `femina.localhost:5173`, log in (with 2FA for the owner), and land in the
Hisabsar app shell. The shell works in light, dark, touch and phone layouts, in English and Nepali, with
BS dates and NPR formatting. All data comes from a mock API that follows the same contract the Django API
will serve later.

**Exit criterion:** `make lint`, `make typecheck`, `make test` and `make e2e` pass locally and in CI, and
Playwright screenshots exist for login, 2FA and the shell at 1440×900 (light and dark), 1366×768,
1024×768 (touch) and 390×844 (phone).

Out of scope here: POS, catalog, offline outbox/Dexie, PWA install, backend. Those are Phase 1 or Phase 0b.

## 2. Decisions that need your approval

These change or interpret `HISABSAR_PLAN.md`. I recommend the first option each time. Once approved, I
record each one as an ADR and update the plan to match.

| # | Decision | Recommendation | Why |
| --- | --- | --- | --- |
| D1 | React 18 + Mantine 7 (as planned) **or** React 19 + Mantine 9 | **React 19.2 + Mantine 9.8** | Mantine 9 is current (9.8.3); Mantine 7 stopped at 7.17.8. Starting on two-majors-old UI code means a forced migration soon. ChhapaKhata already runs Mantine 9 + React 19, so both apps share one stack. |
| D2 | Table library | **`mantine-datatable` 9.x** (replaces `mantine-react-table`) | `mantine-react-table` v2 has been at `2.0.0-beta.9` since Feb 2025 and its peer dependency is `@mantine/core ^7.9`, so it cannot run on Mantine 9. `mantine-datatable` supports Mantine 9 and React 19, and ChhapaKhata already uses it. Its gaps (virtual rows, Excel export) get small wrappers in our `DataTable`. Tables are not needed until Phase 1. |
| D3 | API contract before the backend exists | **Contract-first:** hand-write `frontend/openapi.yaml` for the 4 auth endpoints only. Orval generates the TanStack Query hooks **and** the MSW mock handlers from it. | Keeps the rule "`src/api` is generated, never edited". When Django lands, drf-spectacular's schema replaces the file and any difference shows up as a type error, not a runtime surprise. |
| D4 | TypeScript version | **6.0.x** (not 7.0) | `typescript-eslint` 8.74 needs `typescript <6.1.0`, so TS 7 would break type-aware linting. |
| D5 | Node version | **Node 24 LTS**, pinned in `.nvmrc` and `engines`. pnpm installed with `npm i -g pnpm`. | This Mac has Node 25 (not LTS), and Node 25 no longer ships Corepack. CI and the Docker build will use 24. |
| D6 | Sidebar active state (plan §12.6 says orange bar and icon on a *lighter* background) | **brand-4 `#F98A41` bar and icon on a *darker* steel-6 `#344B52` background** | Measured: orange `#F3701E` on steel-5 `#3F5A62` is **2.51:1**, below WCAG's 3:1 minimum for non-text UI. A lighter background makes it worse. brand-4 on steel-6 is 3.84:1, and the cream label on steel-6 is 7.31:1. Orange is still the active marker; only the shade changes. |

Also, without changing any decision:
- **Mantine `autoContrast` is not enough for orange.** brand-5's luminance is 0.307, just over Mantine's 0.3
  threshold, so autoContrast picks dark text. brand-6 (hover) is 0.230, so text would flip to **white
  (3.75:1, fails AA)** on hover. Every orange fill will set `--hs-on-primary` explicitly, and a unit test
  will check contrast on every token pair (§5, step 3).
- **Design references.** §12.1 lists SwiftSell screenshots, palette cards and a typography sheet to attach.
  Please put them in `docs/design/` before step 8 (app shell). Tokens (step 3) don't need them.
- **Nepali copy.** I will write the `ne` strings, but they need a native speaker to check them before
  Phase 1 ends. Glossary terms (बिल, उधारो, दिन बन्द) will be listed in `docs/glossary.md` for sign-off.

## 3. Repository and GitHub

- You create the GitHub repo (suggested name `hisabsar`, private). I have run `git init -b main` locally,
  with no commits yet. Once the repo exists, share the URL and I'll add it as `origin`. `gh` is not
  installed here, so either install it (`brew install gh`) or push manually.
- Branch per step below (`chore/…`, `feat/…`, `test/…`, `ci/…`), conventional commits, each diff under
  about 400 lines (`pnpm-lock.yaml` excluded). I commit locally only when you ask; pushes and PRs are yours.
- `main` should require the CI check from step 12 to pass (a branch protection rule you set on GitHub).

## 4. Pinned versions (checked on npm, 2 Dec 2026)

Exact versions, no `^`, matching how ChhapaKhata pins.

| Area | Packages |
| --- | --- |
| Core | `react` / `react-dom` 19.2.x, `typescript` 6.0.3, `vite` 8.4.1, `@vitejs/plugin-react` 6.3.0 |
| UI | `@mantine/core`, `hooks`, `form`, `notifications`, `spotlight`, `dates` 9.8.3; `postcss-preset-mantine`; `@tabler/icons-react` 3.55.0; `clsx`; `dayjs` |
| Fonts (self-hosted, so they work offline) | `@fontsource-variable/inter` 5.3.0, `@fontsource/mukta` 5.3.0 (400/500/600/700, Devanagari + Latin subsets) |
| Routing / data | `@tanstack/react-router` 1.170.x + `@tanstack/router-plugin` (file routes), `@tanstack/react-query` 5.108.x, `zustand` 5.1.0, `zod` 4.6.x |
| i18n / dates | `i18next` 27.x, `react-i18next` 18.x, `nepali-date-converter` 3.4.2 |
| API / mocks | `orval` 8.51.0 (react-query + msw output), `msw` 3.0.8; `@faker-js/faker` (seeded) only when list fixtures arrive in Phase 1 |
| Quality | `eslint` 10 + `typescript-eslint` 8.74 (strict-type-checked), `eslint-plugin-jsx-a11y`, `eslint-plugin-react-hooks`, `prettier` 3 |
| Tests | `vitest` 5.1.2 + `@testing-library/react` + `jsdom`, `@playwright/test` 1.65.2, `@axe-core/playwright` |
| Components | `storybook` 11.0.0 + `@storybook/react-vite` |

Before installing, I'll check each new dependency's peer dependencies. Any package not listed here gets a
one-line reason in its commit message.

## 5. Steps (one branch each)

**1. `chore/repo-bootstrap`** — `docs/HISABSAR_PLAN.md`, this plan, `README.md` (setup in 5
commands), `.gitignore`, `.editorconfig`, `.nvmrc`, root `Makefile` (frontend targets now, backend targets
added in 0b), ADRs `0001`–`0006` for D1–D6.

**2. `chore/frontend-scaffold`** — Vite + React + TS strict (`noUncheckedIndexedAccess`,
`exactOptionalPropertyTypes`), `@/` alias, the plan §12.14 folder layout, ESLint flat config, Prettier,
Vitest setup. The ESLint rules enforce the plan's code rules:
- no raw hex/px string literals in `src/features/**`
- `src/features/<a>` may not import `src/features/<b>`
- `src/api/**` is read-only, enforced by a lint-ignore plus a CI check that `make client` produces no diff
- `no-explicit-any`; `MantineProvider` is the only place colours are defined

**3. `feat/theme-tokens`** — `src/app/theme.ts`: the five 10-shade tuples copied exactly from §12.2,
`primaryColor: 'brand'`, `primaryShade: { light: 5, dark: 5 }`, radii (10/16/24), spacing on a 4 px base,
the §12.3 type scale. All `--hs-*` tokens are defined once through Mantine's `cssVariablesResolver`, with
separate light and dark values. Colour scheme follows Light / Dark / System via
`localStorageColorSchemeManager`. **Tests:** a WCAG contrast test over every text/background token pair in
both schemes (AA 4.5:1 for text, 3:1 for UI), and a test that no tuple drifts from the plan.

**4. `feat/typography`** — Inter Variable, then Mukta, then system-ui in one font stack, so mixed
English/Nepali text renders in one line. A `.hs-num` class / `NumberText` sets
`font-feature-settings: "tnum" 1, "cv11" 1`. The display font (Bebas Neue) is deferred until the dashboard
needs it.

**5. `feat/lib-money-bsdate`** — `src/lib/money.ts`:
- `formatNpr(npr)` → `NPR 1,25,000` (whole rupees, ADR 0009; lakh grouping via `Intl.NumberFormat('en-IN')`,
  optional Nepali digits)
- rejects non-integers and non-safe integers

`src/lib/bs-date.ts`:
- `toBs`, `formatBs` → `2083 Mangsir 15`
- `fiscalYearBs` → `"8283"` for FY 2082/83, resetting on Shrawan 1

`MoneyText` component. **Tests** cover the boundaries: last day of Ashadh / Shrawan 1, Chaitra 30 /
Baisakh 1, and negative amounts (returns). BS fixtures are checked against the government calendar, not
just the library's own output. If they disagree, I stop and ask.

**6. `feat/i18n`** — i18next with `en` and `ne` resources and typed keys (a type error on a missing key).
There is a test that `ne` has every key `en` has. The language toggle EN/ने is stored per device. The
Nepali `<html lang>` and font switch apply instantly with no reload.

**7. `feat/touch-mode`** — `TouchModeProvider` + `useTouchMode`:
- turns on by default when `(pointer: coarse)` matches; stored per device
- sets `data-touch` on `<html>` and overrides the theme: default size `lg`, 48 px minimum targets,
  16 px base text, 56 px table rows
- `<Kbd>` hints hidden in touch mode
- a Vitest test checks a target's computed min-height, and Playwright measures it in step 11

**8. `feat/app-shell`** — TanStack Router file routes:
- `/login`, `/login/2fa`
- `/_app/*`: shell with sidebar, holding the 12 §12.6 modules as routes with honest empty states
  ("Products arrive in Phase 1"), not fake data
- `/sell`: full-screen layout, slim top bar, no sidebar

Sidebar (steel, collapsible to icons, Tabler icons at stroke 1.75, D6 active state). TopBar contents:
- shop name + `R1` and today's BS date (AD in a tooltip)
- Ctrl+K Spotlight with navigation actions only for now
- SyncBadge, theme / touch / language toggles, user menu

Below 768 px the sidebar becomes a bottom tab bar (Home, Sell, Stock, Bills, More), and modals become
bottom sheets. Shortcuts: Ctrl+K, Esc, and F2 reserved. Focus ring: 2 px orange with a 2 px offset.

**9. `feat/sync-badge`** — `SyncBadge` with Online / Offline / Syncing N bills / Sync error states,
announced through `aria-live="polite"`. In Phase 0 it reads `navigator.onLine` and a Zustand outbox-count
store that Phase 1's Dexie outbox will feed.

**10. `feat/auth-mock`** — `frontend/openapi.yaml` (D3) for `POST /auth/login`, `POST /auth/2fa/verify`,
`POST /auth/logout`, `GET /auth/me`, with RFC 9457 problem+json errors:
`invalid_credentials`, `account_locked`, `invalid_otp`, `tenant_mismatch`.
- `make client` runs Orval to generate hooks and MSW handlers. A fixture adds the Femina tenant and its
  owner (2FA on, all permissions), using the data style in §12.13. No cashier yet (ADR 0007).
- Login: email + password, show/hide, a caps-lock warning, and a lockout message after 5 failures.
  2FA: a 6-digit `PinInput` with paste support, plus a recovery-code link.
- The tenant shown comes from the hostname (`lib/tenant.ts`) **for display only**. No tenant is ever sent
  in a body or query string.
- Each screen has loading, error and empty states. Unknown-tenant hosts get a clear "shop not found" page.

**11. `test/storybook-playwright`**
- Storybook 11 with a decorator toolbar for light/dark × mouse/touch × en/ne. Stories for MoneyText,
  SyncBadge, EmptyState, PageHeader, Sidebar, TopBar, the three toggles and Kbd hints.
- Playwright projects: `desktop-1440` light + dark, `laptop-1366`, `tablet-1024-touch` (`hasTouch`),
  `phone-390`. They cover login → 2FA → shell, take screenshots, run an axe scan with 0 serious/critical
  violations, and check 48 px targets in touch mode.
- Screenshots are saved for review (`frontend/tests/e2e/screenshots/`), not compared pixel by pixel yet.
  Pixel baselines come later and will be generated inside the official Playwright Docker image, so macOS
  and CI font rendering match.

**12. `ci/frontend`** — `.github/workflows/ci.yml`:
- Node 24, pnpm cache, `pnpm install --frozen-lockfile`
- lint, typecheck, Vitest with coverage (gate 70% on `features` + `lib`)
- an Orval no-diff check, `vite build`, a POS-chunk size report, a Storybook build, and Playwright smoke
  on the desktop and tablet projects

## 6. Folder layout created in this phase

```text
frontend/
  openapi.yaml  orval.config.ts  vite.config.ts  playwright.config.ts  .storybook/
  src/
    app/          providers.tsx theme.ts tokens.css i18n.ts router.tsx touch-mode.tsx
    routes/       __root.tsx  login.tsx  login.2fa.tsx  _app.tsx  _app/*.tsx  sell.tsx
    features/     auth/  shell-placeholders/
    components/ui/ AppShell Sidebar TopBar BottomTabs SyncBadge MoneyText EmptyState PageHeader
                   ThemeToggle TouchModeToggle LanguageToggle KbdHint
    lib/          money.ts bs-date.ts tenant.ts contrast.ts
    locales/      en/*.json  ne/*.json
    api/          (generated by Orval — never edited)
    mocks/        fixtures/ browser.ts node.ts
  tests/e2e/
```

## 7. Risks

| Risk | Mitigation |
| --- | --- |
| Hand-written auth contract drifts from what Django produces | It is only 4 endpoints. Phase 0b's first task is to make drf-spectacular match it, and the Orval no-diff check catches any drift. |
| `nepali-date-converter` month table wrong for 2083+ | Boundary fixtures are checked against the official calendar, and a mismatch blocks the merge. |
| Screenshot flakiness between machines | Baselines come only from the Playwright container; animations are off in tests. |
| `*.localhost` does not resolve in Safari | Development uses Chrome/Firefox; Playwright passes the host explicitly. Documented in README. |

## 8. Not decided here (needed before Phase 1, from §17)

These are Femina's stock data format, udhaaro usage, stitching orders, label and receipt printer models,
online catalog prices, and the barcode format (Code 128 or EAN-13). I'll ask about them when Phase 1
planning starts.

## 9. What changed while building (all recorded in ADRs or commit messages)

- Owner chose **whole rupees, no paisa**, shown as `NPR 1,25,000` (ADR 0009).
- Owner chose **BS, AD or both** per device; all date maths in Nepal time (ADR 0008).
- One `/login` route with two steps instead of `/login` + `/login/2fa`.
- MSW handlers are hand-written against the generated types (ADR 0001 amended).
- Storybook 10.6.9 instead of 11.0.0 (11 was one day old); Playwright 1.65.1; ESLint 10 with
  `@eslint/compat` for jsx-a11y.
- Several plan colours adjusted after measuring contrast (ADR 0006), including the Pay button hover.

## 10. Next: Phase 0b (backend) must also deliver diagrams

Requested by the owner (2026-12-02) for documenting and defending the project. Built alongside the
backend, in `docs/diagrams/`, as Mermaid in Markdown so GitHub renders them and they are versioned with
the code. Each diagram has a short "what it shows / why it matters" note.

| Diagram | Covers |
| --- | --- |
| ER diagram | Every table, keys, and cardinality (1–1, 1–N, N–1, N–M), tenant scoping |
| UML class diagram | Django models and service/selector modules |
| Data flow diagrams | Level 0 (context) and level 1 (POS, sync, back office, reports) |
| Use case diagram | Owner now; Cashier, Manager, Stock keeper, Accountant, Platform admin later |
| Activity diagrams | Checkout, return/exchange, day close, offline sync, purchase posting |
| Sequence diagrams | Login + 2FA, offline sale → sync push, bill numbering |
| State diagrams | Bill (completed/cancelled/returned), cash session, stock count |
| Component and deployment diagrams | Frontend/backend modules; Lightsail, Caddy, Postgres, R2 |
