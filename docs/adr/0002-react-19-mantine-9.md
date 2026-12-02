# 0002 — Use React 19 and Mantine 9 instead of React 18 and Mantine 7

- **Status:** accepted (supersedes the versions in HISABSAR_PLAN.md §4)
- **Date:** 2026-12-02

## Context
The plan was written for React 18 + Mantine 7. On 2026-12-02 npm shows `@mantine/core` 9.8.3 as latest;
the 7.x line ended at 7.17.8 and the 8.x line at 8.3.18. Mantine 9 requires React ≥ 19.2.
ChhapaKhata, which runs on the same server and is maintained by the same developer, already uses
Mantine 9 + React 19.

## Decision
Use React 19.2 and Mantine 9.8 (core, hooks, form, notifications, spotlight, dates), pinned to exact
versions.

## Consequences
- No forced two-major migration in the first year.
- One UI stack across both products: patterns and fixes move between them.
- Libraries that only support Mantine 7 are ruled out (see 0003).
