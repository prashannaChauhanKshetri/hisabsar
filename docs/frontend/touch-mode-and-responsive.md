# Touch mode and responsive layout

## What

- **Touch mode** makes controls large enough for fingers: 48 px minimum targets. It is on
  automatically for touch screens, and can be forced on or off per device (plan §12.8).
- **Responsive layout** adapts the app to laptops (primary), tablets and phones (plan §12.9).

## Why

The counter may be a laptop with a mouse, a touch laptop, or a 10-inch tablet. A cashier tapping fast
with a customer waiting must not hit the wrong button. Screen size and input type are separate things:
a tablet in landscape is as wide as a small laptop but needs big targets. So touch mode depends on the
**pointer type**, not on screen width.

## How

### Touch mode

| Piece | File |
| --- | --- |
| Setting `auto` / `on` / `off` (saved per device) | `src/lib/preferences.ts` → `touchMode` |
| `useTouchMode()`: is it on right now? | `src/app/touch-mode.ts` |
| Theme override applied when on | `touchThemeOverride` in `src/app/touch-mode.ts` |
| Swap between normal and touch theme | `src/app/providers.tsx` |

`auto` means on when the browser reports `(pointer: coarse)`. When touch mode is on:

| Control | Normal | Touch |
| --- | --- | --- |
| Button, TextInput, PasswordInput, PinInput | `md` (42 px) | `lg` (50 px) |
| ActionIcon (icon buttons) | 28 px | 48 px (Mantine's largest preset is 44, so it is set explicitly) |
| SegmentedControl | `md` | `lg` |
| NavLink, Menu items | content height | at least 48 px |

Keyboard shortcut hints are hidden in touch mode.

### Adding a new kind of control

Add it to `touchThemeOverride` if its touch-size height is under 48 px, and to the Playwright
target-size check. The override lists only controls actually in use, so nothing is configured for
components that do not exist yet.

## Questions

**Why not just make everything big all the time?** On a 13-inch laptop with a mouse, big controls waste
space the Sell screen needs (cart and catalog side by side). Big targets help only when fingers are
used.

**Why 48 px when WCAG asks for 44?** The plan sets 48. It is also the Material and Android guidance,
and counter staff tap quickly.

**How do I test touch mode on my laptop?** Set it to `on` in the top bar (or Settings), or use the
device toolbar in Chrome DevTools, which reports `pointer: coarse`.
