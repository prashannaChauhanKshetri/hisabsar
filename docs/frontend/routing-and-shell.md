# Routing and the app shell

## What

- **Routes** (`frontend/src/routes/`): one file per URL, TanStack Router file-based routing. The route
  tree `src/routeTree.gen.ts` is generated from these files and committed.
- **Shell** (`frontend/src/app/shell/`): the layouts every page sits in. These are the sidebar, top
  bar, phone tab bar, Ctrl+K palette, display settings, language switch and module placeholders.
- **Navigation list** (`frontend/src/app/navigation.ts`): the 13 modules in sidebar order. The sidebar,
  phone tabs and Ctrl+K palette all read it.

## Why

- **File routes with typed links.** `<RouterNavLink to="/bills">` is checked by TypeScript. A link to a
  route that does not exist is a compile error, not a 404 in front of a customer.
- **Code splitting per route.** Each page is its own chunk, so the Sell screen does not download
  back-office code. Budget: POS route JS under 250 KB gzipped (plan §12.14). It is about 186 KB today.
- **Sell is outside the back-office layout.** The POS runs full-screen with a slim top bar (48 px), so a
  13-inch laptop has room for cart and catalog side by side (plan §12.6).
- **Real links, not buttons.** Router-aware Mantine components render an `<a>` (`RouterLinks.tsx`), so
  middle-click, "open in new tab" and screen-reader link lists work.

## How

### Routes

| URL | File | Layout |
| --- | --- | --- |
| `/` (Home, owner dashboard) | `routes/_app/index.tsx` | AppLayout |
| `/bills`, `/products`, … `/settings` | `routes/_app/<module>.tsx` | AppLayout |
| `/sell` | `routes/sell.tsx` | SellLayout (full-screen) |
| anything else | `notFoundComponent` in `routes/__root.tsx` | — |

`_app` is a *pathless* layout route: it wraps pages in the shell without adding to the URL. The login
check goes in its `beforeLoad` (step 10).

### Building a module for real

Replace the placeholder in its route file:

```tsx
// routes/_app/bills.tsx
export const Route = createFileRoute('/_app/bills')({
  component: BillsScreen, // from src/features/bills
});
```

### Layout by screen size

| Width | Navigation |
| --- | --- |
| ≥ 768 px (tablet portrait and up) | Teal sidebar (ADR 0010): 24 px icons, gold pill on the active page, an "Others" group (Settings), and a profile card at the bottom with **Log out**. Collapsible to icons (remembered per device) |
| < 768 px (phones) | Bottom tabs: Home, Sell, Stock, Bills, More (a bottom sheet with the rest, plus the profile card and Log out) |

### Top bar

From left to right:

| Item | Notes |
| --- | --- |
| Shop name | With the shop's logo (Settings → Shop); until one is uploaded, its initials on a teal tile (`ShopAvatar`). Then this device's counter code (R1) once chosen in Settings → This device |
| Today's date | In the chosen calendar; rolls over at Nepal midnight |
| Search | Wide search bar (20–32 rem by screen size); opens Ctrl+K / ⌘K |
| Sync status | Icon only (owner's choice): green cloud online, crossed cloud offline, arrows while syncing, warning sign on failure. Full words in a tooltip and read out by screen readers. The outbox feeds it from Phase 1 |
| Display settings | Quick theme, calendar BS/AD/both, digits, touch mode; "All settings" opens Settings |

All four display settings are per device.

### Settings (`/settings?section=display|shop|device|account`)

The reference layout (`docs/design/ref-settings.png`): a sage menu panel on the left, the chosen
section on the right, one setting per row with a hairline between rows. The section is in the URL, so
Back and shared links work.

| Section | Rows |
| --- | --- |
| Display | Language, theme, calendar, touch mode, Nepali digits. Changes apply at once and are saved per device |
| Shop | Needs `settings.edit`. Logo (saved at once), shop details, VAT, bill prefix and footer (one Save). See [shop-settings.md](shop-settings.md) |
| This device | Needs `sales.create`. Which counter this device is; saved on the device (`lib/device.ts`) |
| Account | Name, email, shop, and Log out |

Both the top-bar Display menu and this screen render from `components/ui/display-settings.ts`, so
they always offer the same options. The route composes the sections (`features/settings`, `features/shop` and
`features/auth`), because features never import each other. Sections the user lacks the permission
for are left out of the menu; the server refuses them anyway. Tapping a row's label toggles its switch,
which gives a bigger target on touch screens.

### Keyboard

| Keys | Action |
| --- | --- |
| Ctrl+K / ⌘K | Command palette: jump to any module |
| Esc | Close the open dialog, menu or palette |
| / | Labels: go to the product search |
| Ctrl+P / ⌘P | Labels: print the list (instead of printing the page) |

F2, F4, F6, F8 and the other POS keys (plan §12.5) arrive with the Sell screen.

## Questions

**Why is the profile card one row, when the reference's is tall?** On a 1366×768 laptop, the primary
screen, a tall card pushed Online catalog and Settings out of view. One row keeps every item visible.

**Where is Log out?** In the profile card at the bottom of the sidebar (owner's choice), or in the
More sheet on phones.

**Why is Home in the sidebar when the plan's sidebar list starts at Sell?** The plan's phone tab bar
starts with Home (the owner dashboard), and the owner lands there after login. The sidebar includes it
so both navigations match.

**Why are theme, touch, calendar and digits in one menu instead of separate top-bar buttons?** Five
separate controls do not fit next to search and the sync badge on a 1366 px laptop. Language stays
separate because staff switch it most. This is easy to split out again if wanted.

**Why does the shop name show the subdomain (`femina`)?** There is no login yet. Once `/auth/me`
exists (step 10) it shows the shop's real name. The subdomain is never sent to the API: the server
reads the tenant from the Host header itself (plan §6).

**What does a module that is not built yet show?** An honest placeholder naming the build phase that
delivers it, never fake data.
