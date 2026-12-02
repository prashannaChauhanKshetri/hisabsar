# 0006 — Explicit text colour on orange, and a darker active state in the sidebar

- **Status:** accepted (refines HISABSAR_PLAN.md §12.2 and §12.6)
- **Date:** 2026-12-02

## Context
Contrast ratios measured with the WCAG 2.1 formula:

| Foreground | Background | Ratio | Needed |
| --- | --- | --- | --- |
| `#1A1F29` dark ink | `#F3701E` brand-5 | 5.62 | 4.5 (text) ✓ |
| `#FFFFFF` | `#F3701E` brand-5 | 2.94 | 4.5 ✗ |
| `#FFFFFF` | `#D95F12` brand-6 (hover) | 3.75 | 4.5 ✗ |
| `#F3701E` brand-5 | `#3F5A62` steel-5 sidebar | 2.51 | 3.0 (UI) ✗ |
| `#F98A41` brand-4 | `#344B52` steel-6 | 3.84 | 3.0 ✓ |
| `#EFE3D6` cream label | `#344B52` steel-6 | 7.31 | 4.5 ✓ |

Mantine's `autoContrast` picks black text when a colour's luminance is above 0.3. brand-5 is 0.307,
so it gets dark text, but brand-6 (hover) is 0.230 and would get **white** text, which fails.

## Decision
1. Every orange fill sets its text to `--hs-on-primary` (`#1A1F29`) explicitly. We do not rely on
   `autoContrast` for the brand colour.
2. In the steel sidebar, the active item uses a brand-4 bar and icon on a **darker** steel-6
   background, not orange-5 on a lighter background. Orange still marks the active item.
3. A unit test (`src/app/theme.contrast.test.ts`) checks every text/background token pair in both
   colour schemes, so a palette change cannot silently break contrast.

## Consequences
One shade differs from the plan's wording; the intent (orange = active) is kept and the design passes
WCAG 2.1 AA.
