# Design refresh: teal + gold palette and card layout

Status: **built 2026-12-02** (steps 1–3). Approved with dark text on gold and Log out in the sidebar
profile card. One deviation: the profile card is one row, not tall, so all nav items fit on a
1366×768 laptop.

References from the owner (2026-12-02): the ServePoint POS concept (dashboard, settings, bills,
categories, checkout) and two screens from ChhapaKhata (quotation PDF, staff form). The images stay
local in `docs/design/` (not committed: they are someone else's work).

## 1. Palette, sampled from the reference images

Values are averages of each region's pixel cluster, not guesses by eye.

| Role | Reference | Becomes |
| --- | --- | --- |
| Sidebar | `#1D3C3D` deep teal | `teal` scale, base shade |
| Raised card on sidebar | `#224546` | `teal` one step lighter |
| Primary accent: active item, main button, selected tile, toggles on | `#B29041` gold | `brand` scale (replaces orange) |
| Toggle off, soft accent | `#D1BE8D` light gold | `brand` light shade |
| Page background | `#F6F5F2` cream | `--hs-bg` |
| Cards, panels, checkout panel | `#DBE2DE` sage | `--hs-surface-2` / card fill |
| Second chart colour, "Total order" chip | `#723431` maroon | `maroon` scale (replaces peach) |

Mantine colour names become `brand` (gold), `teal`, `sage`, `cream`, `maroon`. The names `slate`,
`steel` and `peach` go away.

## 2. Where the reference fails readability, and the fix

Measured with the same WCAG test the theme already runs:

| Reference use | Ratio | Needed | Fix (keeps the look) |
| --- | --- | --- | --- |
| White text on gold (active nav "Dashboard") | 3.02 | 4.5 | Dark ink on gold: **5.47** ✓ (same rule as today's orange) |
| Gold as text or links on cream | 2.77 | 4.5 | Darker gold `#7A5E1C` for text: 5.59 on cream, 4.63 on sage ✓ |
| Gold focus ring on cream | 2.77 | 3.0 | `#957530`: 3.96 on cream, 3.28 on sage ✓ |
| Muted text on sage cards | 4.37 | 4.5 | `#505B6E`: 5.21 ✓ |
| Input borders on cream | ~2.4 | 3.0 | Darker sage border, chosen by the contrast test |
| Gold marker on teal sidebar | 3.94 | 3.0 | ✓ as is |
| Cream text on teal sidebar | 10.91 | 4.5 | ✓ as is |

Gold is the new "act here" colour, so the warning colour must stop looking like gold: warning
becomes a burnt orange, and danger a clear red. Both are tested as text and as fills.

Dark mode is not in the reference. It gets teal-tinted dark surfaces (not black), the same gold, and
light gold for text, all through the contrast test.

## 3. Layout and components taken from the reference

| Area | Change |
| --- | --- |
| Sidebar | Deep teal; active item is a **gold pill** with dark text (replaces the side bar marker); a muted "Others" group label; profile card at the bottom (name, role, Log out) |
| Icons | Sidebar 20 → **24 px**, top bar and buttons 20 → 22 px, stroke 1.75 (Tabler) |
| Page header | Back arrow + breadcrumb, then a bold page title |
| Cards | Sage fill, 16 px radius, no border, generous padding (24 px) |
| Buttons | Primary: gold fill with dark text, full width inside panels. Secondary: sage |
| Toggles | Gold on, light gold off |
| Settings (built now, real) | Reference layout: sage sub-menu panel on the left, cream content on the right. Sections: **Display** (theme, language, BS/AD/both, digits, touch mode) and **Account**. Replaces the placeholder |
| Checkout (Sell, Phase 1) | Recorded as the design for Phase 1: product tiles on sage, selected tile gold, right-hand cart panel, gold quantity "+" buttons, full-width gold Pay button. Not built now: it needs the catalogue and outbox |
| Bills (Phase 1) | List of sage cards (left) + detail panel (right) as in the reference. The printed bill follows ChhapaKhata's quotation layout (image 1) |

Spacing follows the existing 4 px grid. Content max width and line length rules stay.

## 4. Not copied

ServePoint's name, logo, illustrations, food photos and restaurant flows (tables, guests, dishes). We
take the palette and layout patterns. Our POS keeps size × colour variants, barcode scanning and udhaaro.

## 5. Steps (one branch each, every step: lint, typecheck, unit tests, Playwright screenshots)

1. `feat/palette-teal-gold`: new scales and tokens, contrast tests updated (ADR 0010 supersedes
   the palette part of plan §12.2 and ADR 0006's values).
2. `feat/shell-restyle`: sidebar gold pill, bigger icons, profile card, page header with breadcrumb.
3. `feat/settings-screen`: the Settings screen in the reference layout, with real device settings.
4. Docs: theme guide, screenshots compared side by side with the references.
