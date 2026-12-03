# Frontend architecture

## What

One React app serves three audiences from the same code:

- the **counter POS** (Sell screen, full-screen, must work offline),
- the **back office** (products, stock, bills, ledgers, reports),
- the **owner's phone** (dashboard, stock lookup, simple billing).

Stack: React 19, TypeScript 6 (strict), Vite 8, Mantine 9, TanStack Router + Query, Zustand, Zod,
i18next. Versions and the reasons for them are in ADRs 0002–0005.

## Why this shape

- **One app, not three.** One deploy, one design system, one login. Layouts change by route and by
  screen size, not by codebase.
- **Feature folders.** Each business area (sell, bills, products…) owns its screens, hooks and local
  state. A feature can be understood, changed or deleted without reading the others.
- **Generated API client.** Hand-written fetch code drifts from the server. Orval generates typed hooks
  from the OpenAPI contract, so a server change becomes a compile error (ADR 0001).
- **No business rules in components.** Totals, VAT, stock and numbering are decided by the server
  (plan §11). The UI may *preview* a total, but the server recomputes and wins.

## How

### Folders (`frontend/src`)

| Folder | Holds | May import |
| --- | --- | --- |
| `app/` | Providers, theme and tokens, router, i18n, touch mode, navigation list | everything below |
| `app/shell/` | Layouts: sidebar, top bar, phone tabs, Ctrl+K palette, placeholders | `components/ui`, `lib`, `app` |
| `routes/` | One file per URL (TanStack Router file routes). Thin: picks a layout and a feature screen | `features`, `components/ui`, `lib` |
| `features/<domain>/` | Screens, feature hooks, feature state (Zustand), feature tests | its **own** folder, `components/ui`, `lib`, `api` |
| `components/ui/` | Design-system components (MoneyText, DateText, EmptyState, SyncBadge…) with stories | `lib`, `app/tokens` |
| `lib/` | Pure helpers (money, calendar, digits, contrast), the API fetch wrapper and per-device stores | other `lib` files; `api/model` types |
| `api/` | **Generated** by Orval. Never edited | — |
| `mocks/` | MSW setup and fixture data for the mock API | `api` |
| `locales/` | `en` and `ne` translation files | — |
| `test/` | Vitest setup | — |

### Rules enforced by tooling, not by memory

| Rule | Enforced by |
| --- | --- |
| A feature never imports another feature | ESLint `hisabsar/feature-boundaries` (`frontend/eslint/hisabsar-plugin.js`) |
| No raw hex colours or px values in features and routes | ESLint `hisabsar/no-raw-style-values` |
| No `parseFloat` / `toFixed` near money | ESLint `no-restricted-globals` / `no-restricted-properties` |
| No `any` | ESLint `@typescript-eslint/no-explicit-any` |
| `src/api` is generated | ignored by ESLint and Prettier; CI checks `make client` gives no diff |
| Accessibility basics | `eslint-plugin-jsx-a11y`, axe in Playwright |

The two `hisabsar/*` rules have their own tests in `frontend/eslint/hisabsar-plugin.test.js`.

### Data flow

```text
openapi.yaml ──(make client / Orval)──▶ src/api/*  (typed TanStack Query hooks + MSW handlers)
                                              │
features/<domain>/use-*.ts  ◀─────────────────┘   wraps a generated hook, adds UI concerns only
        │                                         (toasts, optimistic flags, navigation)
        ▼
features/<domain>/*Screen.tsx  ──▶ components/ui/*  ──▶ lib/* (format money, dates)
```

Server state lives in TanStack Query. Device-only state (theme, touch mode, calendar display, language,
and later the outbox count) lives in small Zustand stores or Mantine's own managers, persisted to
`localStorage` per device.

## Questions

**Can two features share a component?** Yes, once it is generic. Move it to `components/ui` (with a
story), or the logic to `lib`. If it only makes sense for both features together, the boundary between
them is probably wrong. Raise it before working around the lint rule.

**Where does a calculation go, for example a cart total?** The authoritative total comes from the server.
The Sell screen needs an instant total offline, so the same maths lives in `lib/bill-maths.ts` and is
tested on the server's own fixtures. The server recomputes on sync and rejects mismatches (plan §9).

**Why is `routes/` separate from `features/`?** Routes deal in URLs, layouts and loaders. Features deal
in business screens. A screen can move to another URL without touching the feature.
