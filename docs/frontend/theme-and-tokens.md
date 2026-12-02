# Theme and tokens

## What

All colours, type sizes, spacing, radii and breakpoints are defined in two files:

- `frontend/src/app/tokens.ts`: the five colour tuples (`brand`, `slate`, `steel`, `cream`, `peach`)
  and the semantic tokens (`bg`, `surface`, `text`, `primary`, `dangerText`…) for light and dark.
- `frontend/src/app/theme.ts`: the Mantine theme. It holds the type scale, spacing, radii and
  breakpoints, turns the semantic tokens into `--hs-*` CSS variables, and decides the text colour on
  filled colours.

## Why

- **Dark mode and touch mode for free.** A component that uses `var(--hs-surface)` is correct in both
  schemes without any per-screen code. A raw `#FFFFFF` is wrong in one of them. ESLint blocks raw
  hex and px in feature code for this reason.
- **Accessibility is tested, not hoped for.** Every token pair the UI uses has a WCAG contrast test.
  Several plan values were adjusted after measuring (ADR 0006).
- **Orange means "act here".** The 60-30-10 rule keeps orange for the primary action, the active nav
  item, the focus ring and the hero KPI. If everything is orange, nothing is.

## How

### Use a token

```tsx
import { hs } from '@/app/tokens';

<Text c={hs('text2')}>Last synced 2 min ago</Text>     // style prop → var(--hs-text-2)
<Button>Pay Rs 3,300</Button>                          // primary = brand; ink text applied automatically
```

In CSS modules: `color: var(--hs-text-3); background: var(--hs-surface-2);`

### Token list

| Token | Use for |
| --- | --- |
| `--hs-bg` | App background |
| `--hs-surface`, `--hs-surface-2` | Cards and panels; inputs, table headers, cart |
| `--hs-border` | 1 px borders |
| `--hs-text`, `--hs-text-2`, `--hs-text-3` | Body text; secondary text; hints and captions |
| `--hs-primary`, `--hs-primary-hover`, `--hs-on-primary` | Orange fills and the dark ink text on them |
| `--hs-primary-text` | Orange used as text or links |
| `--hs-focus-ring` | Keyboard focus outline (set globally; you never apply it by hand) |
| `--hs-info` | Neutral information |
| `--hs-success`, `--hs-warning`, `--hs-danger` | Fills, icons and borders for status |
| `--hs-success-text`, `--hs-warning-text`, `--hs-danger-text` | Status colour used as **text** |
| `--hs-sidebar-*` | Sidebar background, labels, active item |

### Scales (plan §12.3–12.4, §12.9)

| Scale | Values |
| --- | --- |
| Font size `xs sm md lg xl` | 12 · 14 (tables) · 16 (body) · 18 · 20 px |
| Headings `h1…h6` | 40 (KPI) · 32 · 24 · 20 · 18 · 16 px, weight 600 |
| Spacing `xs sm md lg xl` | 4 · 8 · 16 · 24 · 32 px |
| Radius `xs sm md lg xl` | 4 · 6 · 10 (inputs, buttons; default) · 16 (cards) · 24 (panels, sheets) px |
| Breakpoints (min-width) | `xs` 0 · `sm` 576 · `md` 768 · `lg` 1024 · `xl` 1280 (primary laptop) · `xxl` 1600 px |

Money and other numbers use the `.hs-num` class for tabular figures, so columns line up.

### Fonts

Inter (UI) and Mukta (Nepali) are bundled with the app (`src/app/fonts.ts`), not fetched from Google
Fonts: the counter must work offline, and the CSP allows only our own origin. The stack is
`'Inter Variable', Mukta, system-ui`. Inter has no Devanagari glyphs, so the browser draws Nepali in
Mukta automatically, and mixed lines like `Rs 1,250 — कुर्ता` just work. Mukta's Devanagari files
download only when Nepali text appears on screen. The optional display font for KPIs (plan §12.3) is
not added until the dashboard needs it.

### Colour scheme

Light / Dark / System, stored per device under `hs-color-scheme`. `public/color-scheme.js` applies it
before React loads, so dark-mode users never see a white flash. It is a file, not an inline script,
because the production CSP blocks inline scripts.

## Questions

**Why is the Pay button's text dark, not white?** White on our orange is 2.94:1 and fails WCAG AA. Dark
ink is 5.62:1. The theme picks the higher-contrast text colour for every filled colour automatically.

**Why does the Pay button get lighter on hover?** Its text is dark, so a darker hover lowers contrast
(4.40:1 on brand-6, a fail). A lighter hover raises it.

**I need a new colour. What do I do?** Add a semantic token in `tokens.ts` for both schemes, add its
pairs to `theme.contrast.test.ts`, and make sure they pass. Never use a palette shade straight from a
feature.

**Why are `xs` breakpoint styles always on?** `xs` is the phone band, starting at 0 px. Mobile-first
styles go there or unprefixed; larger screens override from `sm` up.
