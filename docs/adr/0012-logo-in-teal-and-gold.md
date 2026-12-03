# 0012 — The bookmark-S logo, in the app's teal and gold

- **Status:** accepted
- **Date:** 2026-12-03
- **Decided by:** project owner (logo, colours, English-only lockup), developer (geometry fixes)

## Context
The owner's designer delivered a logo: an angular S with a ledger-bookmark cut and a small tab, in
midnight navy and vermilion on warm paper, with the name "Hisabsar" set in a sans serif. The app's
palette is teal and gold (ADR 0010). Two reds in one product (maroon and vermilion) could also read as
warnings at the counter.

Three things in the original would not survive real use:
- The tab touches the top bar. On a one-colour thermal bill the two merge and the tab disappears.
- The right bar's inner edge jogs by 8 units (x 342 → 350), under half a pixel at favicon size.
- The navy S nearly vanishes on dark backgrounds.

## Decision
- Keep the shape; recolour it to the app palette: S in teal-7 `#1D3C3D`, tab in gold `#B29041`, on
  cream. On teal or in dark mode, the S is cream `#F6F5F2` with the same gold tab.
- The top bar stops 8 units short of the tab, so the tab stays separate in black.
- Every stroke is 64 units wide; the right bar's inner edge is one straight line.
- English lockup only. The UI is English by default; Nepali is chosen in Settings → Display.

## Consequences
One palette across the app, the bill and the brand. The files live in `frontend/public/brand/`; usage
is in `docs/frontend/brand.md`. The gold tab on cream is 2.8:1, so it is decoration: the S itself
(10:1) carries the mark.
