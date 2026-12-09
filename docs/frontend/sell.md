# The Sell screen: finding items and building the bill

## What

Milestone 1C.4 of [Phase 1C](../plans/phase-1c-sell.md), following its approved §3a. The counter
screen at `/sell`: search or tap to find an item, pick its size and colour, and build the bill in
the cart. Everything reads the device's own catalog ([offline.md](offline.md)), so it works with no
network. Milestone 1C.5 adds paying: the checkout panel, the done screen and the 80 mm bill.

| File | Does |
| --- | --- |
| `features/sell/SellScreen.tsx` | Checks it can sell here (permission, counter chosen, catalog pulled), then lays out the counter and wires the keys |
| `features/sell/CatalogPanel.tsx` | Search box (name, design code, fabric or barcode), category chips, product tiles |
| `features/sell/ScanDialog.tsx`, `scan.ts` | The phone's camera as the scanner; `lib/barcode-reader.ts` decodes ([ADR 0013](../adr/0013-zxing-for-camera-scanning.md)) |
| `features/sell/ProductTile.tsx` | One product: photo, name, code · fabric, price range, stock |
| `features/sell/VariantPicker.tsx` | Colours × sizes grid with the stock in each cell |
| `features/sell/CartPanel.tsx` | Lines, totals, bill discount, Hold / Held carts, Clear, Pay |
| `features/sell/CartLineRow.tsx` | One line: quantity stepper, line discount, remove, "Stock: N" note |
| `features/sell/DiscountPopover.tsx` | A discount in NPR or %, for a line or the whole bill |
| `features/sell/PhoneCartBar.tsx` | On phones: "3 items · NPR 4,450 · Pay" at the bottom, opens the cart |
| `features/sell/cart-store.ts` | The cart (Zustand, saved in `localStorage` as `hs-cart`) |
| `features/sell/holds.ts` | Hold, recall (swapping with the cart on screen) and the 24-hour clean-up, in `db.holds` |
| `features/sell/search.ts` | Barcode lookup and word search |
| `features/sell/use-sell-catalog.ts` | The live catalog from IndexedDB; stock = last known level − this device's unsent sales |
| `features/sell/CheckoutPanel.tsx` | Amount to pay, Cash / QR / Split, quick amounts, change, Complete sale; saves to the outbox |
| `features/sell/payment.ts` | Quick amounts, what is still missing, and the payments to save (pure, unit-tested) |
| `features/sell/Keypad.tsx` | Number pad for cash on phones and in touch mode |
| `features/sell/SaleDone.tsx` | Bill number, change to give, Print bill, Send on WhatsApp, New sale |
| `components/ui/BillPrint.tsx`, `bill.module.css` | The 80 mm bill, printed through the browser's print dialog |
| `lib/option-order.ts` | Sizes and colours in the shop's order (shared with Products) |
| `lib/money.ts` `formatRupees` | `1,25,000` without "NPR", for the bill's amount column and price ranges |
| `lib/device.ts` `autoPrint` | Settings → This device → "Print the bill automatically" (off by default, P6) |

## How it behaves

- **Layout.** From tablets up (`md`, 768 px) the cart is on the left (40 %) and the catalog on the
  right (60 %); each scrolls on its own, so Pay never moves. On phones the catalog fills the screen
  and the cart opens as a full sheet from the bar at the bottom.
- **Finding an item.** The search box has focus on keyboard devices (not on touch, where it would
  pop the on-screen keyboard). Enter with a barcode adds that item at once: this is what a scanner,
  or the phone camera in 1C.4b, sends. An unknown barcode is said so under the box. Enter with one
  product left opens it. At most 120 tiles are drawn; typing narrows the rest.
- **Scanning (1C.4b).** On touch devices **Scan** opens the camera and stays open, so a pile of
  clothes is scanned tag after tag; each one is confirmed under the picture. Only what is inside the
  frame is read. A tag counts once while it stays in view, and again after a second out of view (for
  two of the same item). It uses the same lookup as a typed barcode, and works with no network. The
  camera goes off when the dialog closes. Each scan beeps, high when found, low when not (3E,
  `lib/beep.ts`); a USB scanner beeps by itself.
- **Picking.** A product with one variant is added by its tile. Otherwise the picker shows colours
  down and sizes across, "2 left" in each cell, and the price in each cell only when prices differ.
- **The cart is the confirmation; no toasts.** The line just added glows sage for 0.6 s (none with
  reduced motion) and scrolls into view; adding the same size and colour again raises its quantity.
  The phone bar pulses once. Screen readers hear "Added Kurtha A-12, M, Black. 3 items, NPR 4,450."
- **Stock.** Selling past the recorded stock is allowed (P8); the line shows "Stock: 1" in orange.
- **Discounts.** Per line or for the whole bill, in NPR or %. A rupee discount can't be more than its
  amount: the form says "At most NPR 2,400", and the cart trims a line discount if the quantity drops.
  If the bill still can't be added up, Pay is disabled and the reason is shown above it.
- **Totals.** Subtotal and VAT appear only when there is a discount or VAT; the total is 40 px in
  tabular figures. Amounts come from `lib/bill-maths.ts`, the same rules as the server.
- **Hold and recall.** Hold (F8) puts the cart aside on this device. "Held carts" appears when there
  is one; recalling a cart while another is on screen holds that one in its place, in one
  transaction, so neither is lost. Held carts older than 24 hours are dropped.
- **Clear** asks first, with Keep focused.
- **Keys** (desktop): F2 search, F4 pay, F6 customer, F8 hold, Ctrl+D (⌘D) bill discount, Ctrl+Z
  (⌘Z) undo a removed line. They work from inside the search box, where the cursor usually is.
  **+ and −** change the quantity of the line last added, from anywhere but a text field, and from
  the search box while it is empty. Hints are shown as `Kbd` chips on the buttons (the +/− ones in
  the stepper's tooltip of the line they change), and hidden in touch mode. (3E)
- **Removing a line** can be undone for 5 seconds: "Removed Kurtha A-12. Undo" above the totals.
  The line comes back where it was, with its quantity and discount, and the bill discount if it was
  the last line. A line added again in the meantime is left as it is. (3E, `cart-store.ts`)
- **Recent** (the chip after All): products sold on this counter, newest first, at most 24, kept in
  `localStorage` like held carts (`recent.ts`). Search narrows it in the same order. (3E)
- **Nothing found** offers "Add a product" to those allowed to (`catalog.edit`). It is a link, so
  Back returns to Sell with the cart as it was. (3E)

## Checkout (1C.5)

- **Pay** (F4) opens the checkout as a panel over the cart (full screen on phones). Esc or the back
  arrow returns to the cart with nothing lost.
- **Top:** the amount to pay, large, with "Estimate · This is not a tax invoice" or "Tax invoice"
  (the shop's VAT mode). "3 items" opens the lines, discount and VAT.
- **Cash** (the default): typed on a keyboard, or with the number pad on touch screens. Quick amounts
  are the exact amount, the next hundred, and the next 500 and 1,000 above: 4,450 → 4,450, 4,500,
  5,000; 1,000 → 1,000, 1,500, 2,000. **Change to give** sits in the footer, never scrolled away,
  and is the largest number on the panel.
- **QR:** one tick, "Customer paid NPR 4,450 by QR" (A12). **Split:** the cash part is typed; the QR
  part is the rest, ticked the same way. Switching method clears the tick.
- **Complete sale** is gold and disabled until the payment covers the bill, with the reason under
  it ("NPR 100 more needed"). Enter completes. The bill is numbered and saved in the outbox in one
  transaction (`saveSale`), then the cart is cleared. Nothing waits for the network.
- **Done:** the bill number, the change (large), Print bill, and New sale with the focus (Enter).
  When the bill names a customer with a mobile number, **Send on WhatsApp** opens WhatsApp on this
  device with the bill typed in, in English like the paper (`components/ui/bill-text.ts`); the
  cashier presses send. Nothing is sent by itself and no paid service is used (Q29).
- **The bill** (80 mm): shop name, legal name, address, phone, PAN/VAT No.; Estimate or Tax invoice;
  bill number, BS date and time, counter; then the items, each name on its own full-width row (it
  wraps, never cut) above qty, rate and amount in fixed right-aligned columns; subtotal, discount,
  VAT, total; cash, QR and change; the shop's footer. Only the bill reaches the printer: the print
  CSS hides the app. With "Print the bill automatically" on, it prints as the sale completes.

## Why it is built this way

- **Prices are fixed when an item is added:** the price the customer was told. A price changed on
  the server while the cart is open does not move it (plan §8.4).
- **The cart is in `localStorage`,** so a reload or a closed tab never loses a half-made bill.
- **Held carts are in IndexedDB** with the outbox, and only on this device (plan S6).
- **The route passes `canSell`:** features never import each other, so Sell does not read the
  session itself.

## How to test

- Unit: `features/sell/sell.test.ts` (cart quantities and discounts, search ranking and barcodes,
  hold / recall / clean-up on `fake-indexeddb`), `features/sell/payment.test.ts` (quick amounts,
  change, short cash, QR tick, split).
- End to end: `tests/e2e/sell.spec.ts`, on all five projects: no counter; create a two-size product,
  pull it, search, pick M, the announcement, the stock note, a 10 % bill discount, hold and recall,
  the accessibility scan and the 48 px touch check. Checkout: no cash, short cash (typed or on the
  pad), a quick amount and its change, Complete sale, the bill number, New sale focused, the print
  sheet under print media, New sale. Screenshots: `sell-no-counter`, `sell-catalog`, `sell-picker`,
  `sell-discount`, `sell-cart`, `checkout-cash`, `checkout-done`, `bill-80mm`, and on phones
  `sell-phone-bar`.

  Scanning (phone and tablet): a fake camera shows a real tag with the network cut; counted once while
  in view, again after it was gone; an unknown tag; the camera is off after Done.
- By hand, before the shop uses it: real phones, real printed tags, shop light. The tests cannot say how
  well a given phone focuses.

## Questions

- **Can a cashier change a price at the counter?** Not yet: only discounts. A price override would
  need a manager PIN (plan §10.1) and is not in Phase 1.
- **Why not show stock per size on the tile?** Tiles stay readable on a phone; the picker has it.
- **Direct printing to a thermal printer without the dialog?** Browsers always show their print
  dialog unless the device is set up for kiosk printing. That is a set-up step for the counter
  device (to be written in the hardware test, plan §12.7.12), not app code.
- **A bill in Nepali?** It follows the screen language today. Ask the owner whether customers should
  always get English, Nepali, or both.
