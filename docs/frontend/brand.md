# Logo and brand files

## What

`frontend/public/brand/` holds the logo in three colour schemes and three layouts:

| File | Layout | Use on |
| --- | --- | --- |
| `mark.svg` | The S alone, 192 × 272 | Cream or white backgrounds |
| `mark-reversed.svg` | Cream S, gold tab | The teal sidebar, dark mode |
| `mark-mono.svg` | All black | Thermal bills, stamps, one-colour print |
| `logo.svg` (`-reversed`, `-mono`) | S over the name, as designed | Login, splash, printed material |
| `logo-horizontal.svg` (`-reversed`, `-mono`) | S beside the name, 64 high | App header, bill header |

`frontend/public/favicon.svg` (cream S on a teal tile) and `apple-touch-icon.png` (180 × 180) are linked
from `index.html`.

In the app:
- **Sidebar:** `BrandLogo surface="onDark"` (the cream logo on teal, in both colour schemes).
- **Login:** `BrandLogo` (teal in light mode, cream in dark mode), with the shop's `ShopAvatar`.
- **The shop's own mark** is separate from the Hisabsar logo: `ShopAvatar` shows the shop's uploaded
  logo, or its initials on a teal tile until there is one.

## Why

- **Teal and gold, not the designer's navy and vermilion** (ADR 0012): one palette for the app, the
  bill and the brand.
- **A gap between the tab and the top bar:** in black-only print the tab would otherwise merge into
  the bar and the mark would lose its one distinguishing detail.
- **SVG with outlined text:** the name looks the same everywhere, with no font to load.
- **English only:** the app opens in English. Nepali is a choice in Settings, so the logo has no
  Nepali lockup.

## How

```tsx
<BrandLogo height={30} surface="onDark" />  // on the teal sidebar
<BrandLogo height={36} />                   // on a page; follows light/dark mode
<ShopAvatar name={shopName} size={28} />   // the shop, not Hisabsar
```

Rules:
- Use the files as they are. Do not recolour, stretch, outline, add shadows or rotate.
- Keep clear space around the mark of at least the tab's width (40 units at full size).
- Smallest sizes: the mark at 16 px, the horizontal logo at 24 px high.
- The gold tab is decoration (2.8:1 on cream). Never rely on it alone to mean anything.

Geometry, on the 192 × 272 grid, strokes 64 wide:

```
S top     M144 0H0V152H96V96H64V64H144Z
S bottom  M128 120H192V272H0L32 240L0 208H128Z   (bookmark cut on the left)
Tab       M152 0H192V64H152Z                     (8 units clear of the top bar)
```

## Questions

**Can the logo animate?** Yes, as designed (tab first, then the S, then the name), only on the login or
splash screen, under 600 ms, and never when the device asks for reduced motion. Billing never waits
for it. Not built yet.

**Is the original design kept?** The designer's navy/vermilion SVG stays with the owner; it is not in
the repository.
