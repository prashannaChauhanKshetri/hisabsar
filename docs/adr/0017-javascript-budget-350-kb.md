# 0017 — A first screen's JavaScript: at most 350 KB gzipped

- **Status:** accepted (departs from HISABSAR_PLAN.md §12.14 "POS route JS under 250 KB gzipped")
- **Date:** 2026-12-09
- **Decided by:** project owner (Phase 3B)

## Context
Phase 3B measured the built app as production will serve it: every script a screen asks for until the
network is quiet, gzipped. Before any change: Login 233 KB, Home 331, Reports 347, Sell 360.

Most of it is the stack the ADRs chose: React DOM (about 62 KB), Mantine with its pop-over
positioning (about 40 KB), Dexie for offline selling (31 KB), the router, i18next and React Query
(about 40 KB together). Meeting 250 KB would mean replacing several of them (ADRs 0002 to 0005).

Lighthouse on a phone, the measure users feel, already passed the plan's 90 on every screen.

## Decision
- **Two cuts.** Only the language in use is downloaded (each is about 20 KB). The camera decoder,
  which Sell prepares after it is on screen so scanning works offline, is not counted: it does not
  delay the screen.
- **A limit of 350 KB gzipped per first screen**, checked in CI (`tests/e2e/performance.spec.ts`) for
  Login, Home, Sell and Reports. After the cuts: Login 212, Home 320, Reports 326, Sell 338.
- **Lighthouse performance at least 90 on a phone** stays, checked in CI
  (`tests/e2e/lighthouse.spec.ts`): Login 100, Home 100, Sell 97, Reports 100.

## Consequences
- The JavaScript cannot quietly grow: a library that adds more than about 12 KB to Sell fails CI and
  needs a decision.
- After the first visit the service worker serves every file from the device, so day-to-day opening
  does not download them at all.
- Further cuts, if ever needed: load Dexie only on the screens that sell; lighter date conversion.
