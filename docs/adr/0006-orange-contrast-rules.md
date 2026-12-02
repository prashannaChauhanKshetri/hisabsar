# 0006 — Colour values adjusted to pass WCAG 2.1 AA

- **Status:** accepted; colour *values* superseded by ADR 0010 (teal and gold). The rules still
  apply: text colour on fills chosen by measured contrast, readable text shades, tested pairs.
- **Date:** 2026-12-02

## Context
Every text/background pair in the plan's tokens was measured with the WCAG 2.1 formula
(`frontend/src/lib/contrast.ts`). AA needs 4.5:1 for text and 3:1 for UI parts such as focus rings
and state markers. Most pairs pass; these did not:

| Pair (light mode unless noted) | Plan value | Ratio | Needed |
| --- | --- | --- | --- |
| White text on orange `#F3701E` (Mantine's default for filled buttons) | — | 2.94 | 4.5 |
| Dark ink on brand-6 `#D95F12` (plan's hover colour) | hover = brand-6 | 4.40 | 4.5 |
| Muted text `#64718A` on surface-2 `#F5EDE3` | `--hs-text-3` | 4.24 | 4.5 |
| Orange text brand-7 `#C2540A` on cream bg | `--hs-primary-text` | 4.31 | 4.5 |
| Success / warning / danger used as text on white | `#2F9E6B` / `#C98A00` / `#D64545` | 3.37 / 2.95 / 4.38 | 4.5 |
| Orange focus ring `#F3701E` on cream bg | focus ring = brand-5 | 2.75 | 3.0 |
| Orange marker `#F3701E` on steel-5 sidebar `#3F5A62` | active = orange on lighter bg | 2.51 | 3.0 |
| Dark: danger `#E56A6A` on surface-2 `#232B38` | `--hs-danger` | 4.48 | 4.5 |

Mantine's `autoContrast` would not fix the first row reliably either. It switches to dark text above
luminance 0.3, and brand-5 is 0.307.

## Decision
1. **Text on filled colours is chosen by measured contrast** (`variantColorResolver` in
   `frontend/src/app/theme.ts`). Whichever of dark ink `#1A1F29` or white has the higher ratio wins. For
   every light orange or peach shade that is dark ink, as the plan intends.
2. **Hover on ink-text fills goes one shade lighter**, not darker. The Pay button hovers to brand-4
   (ink on brand-4 is 6.87:1). `--hs-primary-hover` is brand-4 in light mode. Dark mode keeps the plan's
   peach-4.
3. **Readable shades replace failing ones as text:** `--hs-text-3` `#5A6680`, `--hs-primary-text`
   brand-8 `#9A420A`, and new `--hs-success-text` `#1F7A52`, `--hs-warning-text` `#8A5D00`,
   `--hs-danger-text` `#B83232` (dark: `#EE7B7B`). The plan's status colours stay as they are for fills,
   icons and borders.
4. **Focus ring** is `--hs-focus-ring`: brand-6 in light mode (≥ 3.24:1 on every surface), brand-5 in
   dark mode.
5. **Sidebar active item:** brand-4 bar and icon on a *darker* steel-6 background (3.84:1). The cream
   label on it is 7.31:1.
6. `frontend/src/app/theme.contrast.test.ts` checks every pair the UI uses, in both schemes. A colour
   change that fails AA fails CI.

## Consequences
- The visual identity is unchanged: same hues, same 60-30-10 balance. Only some shades moved.
- A new colour token needs a matching row in the contrast test before it can be used.
