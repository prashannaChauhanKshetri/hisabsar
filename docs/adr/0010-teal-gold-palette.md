# 0010 — Teal and gold palette, sampled from the owner's reference designs

- **Status:** accepted (replaces the palette in HISABSAR_PLAN.md §12.2 and the colour values in ADR
  0006; ADR 0006's *rules* still apply)
- **Date:** 2026-12-02
- **Decided by:** project owner (palette, dark text on gold), developer (readable shades)

## Context
The owner chose the ServePoint POS concept (images in `docs/design/`, kept local) as the visual
direction: deep teal sidebar, gold accent, cream page, sage cards. Colours were sampled from the images
as pixel-cluster averages:

| Role | Sampled |
| --- | --- |
| Sidebar | `#1D3C3D` |
| Raised card on sidebar | `#224546` |
| Gold accent | `#B29041` |
| Light gold (toggle off) | `#D1BE8D` |
| Page | `#F6F5F2` |
| Cards and panels | `#DBE2DE` |
| Maroon | `#723431` |

Measured against WCAG 2.1 AA, some of the reference's own uses fail:

| Pair | Ratio |
| --- | --- |
| White text on gold | 3.02 |
| Gold text on cream | 2.77 |
| Gold focus ring on cream | 2.77 |
| Muted text on sage | 4.37 |
| Sage input borders | under 3 |

## Decision
- Mantine scales `brand` (gold), `teal`, `sage`, `cream` and `maroon`, built around the sampled
  anchors. `slate`, `steel` and `peach` are removed.
- Gold is for fills and markers. Text on gold is dark ink (5.47:1). Gold *as text* uses brand-8
  (5.97:1 on cream). The focus ring uses brand-7. Input borders use sage-8 (3.73:1).
- The sidebar's active item is a gold pill with dark text, as the owner approved.
- Warning becomes burnt orange so it cannot be mistaken for the gold primary.
- Cards are sage on the cream page, with no border.
- Dark mode, which the reference does not show, uses teal-tinted surfaces and the same gold.

## Consequences
The app matches the owner's references. Every token pair is tested in both schemes
(`theme.contrast.test.ts`), so the look and AA readability cannot drift apart.
