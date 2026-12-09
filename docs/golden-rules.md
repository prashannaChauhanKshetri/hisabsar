# The 8 golden rules: audit

Shneiderman's 8 golden rules, as the plan applies them to this POS (`HISABSAR_PLAN.md` §12.5), checked
rule by rule against the app as built (Phase 3E, 2026-12-09). Each rule lists:

- where it is met;
- what was missing and is now fixed (**3E**);
- what is left as it is, and why.

The screenshots are from the Playwright runs (`tests/e2e/golden-rules.spec.ts` and the screen specs),
on the desktop unless the name says otherwise. Every claim marked 3E has a test.

## 1. Strive for consistency

**Met**
- **One word per thing.** The glossary (`docs/glossary.md`) is followed in `en.ts` and `ne.ts`: Bill
  (never invoice or receipt), Credit (उधारो), Counter, Day close. The only "invoice" is the legal title
  printed on a VAT bill ("Tax invoice", "This is not a tax invoice").
- **The same layout on every list.** Bills, Products, Stock, Customers, Suppliers and Purchases share:
  - the page header with the main action on the right (`PageHeader`);
  - search first, then the filters, in one row;
  - the same table, empty state (`EmptyState`) and skeletons.
- **The main action is gold and in the same place:** top right on lists, bottom of the panel on Sell
  and in dialogs. Gold is used only for that (ADR 0010).
- **The same keys everywhere:** `/` searches on every list, Esc closes, Ctrl+K opens search from any
  screen.

**Fixed in 3E**
- Products had no `/` key, and Products and Bills showed no `/` hint. Both now match the other lists.

**Left as it is**
- The plan's text said F6 hold and F8 recall. Sell was built with F6 customer and F8 hold. The owner
  kept the keys as built (Q30), and the plan now says so.

![Bills list](golden-rules/rule1-bills.png)

## 2. Enable frequent users to use shortcuts

**Met**
- On Sell:
  - F2 search, F4 pay, F6 customer, F8 hold. They also work from inside the search box.
  - Ctrl+K command palette.
  - `/` on every list.
  - Enter adds a scanned barcode at once.
- **Hints as `Kbd` chips on desktop,** hidden in touch mode: on Pay, Hold, Customer, the search boxes
  and the top-bar search.

**Fixed in 3E**
- **+ and −** change the quantity of the line last added. They work from the empty search box, where
  the cursor waits after a scan, but never type into a field. The stepper of that line shows them in
  its tooltip.
- **Ctrl+D (⌘D)** opens the bill discount, with a hint on the button.
- **Recent** on Sell: a chip after All shows the products sold on this counter, newest first. It works
  offline.

**Left as it is**
- **Favourites** (plan) are not built. Recent covers the same need without anyone keeping a list.

![Key hints](golden-rules/rule2-key-hints.png)
![Recent](golden-rules/rule2-recent.png)

## 3. Offer informative feedback

**Met**
- **Adding an item:** the cart line glows and scrolls into view, the phone bar pulses, and screen
  readers hear "Added Kurtha, M, Black. 3 items, NPR 4,450".
- **The sync badge is always in the top bar:** online, offline, or bills waiting to send.
- **Every save says so:** a toast where the screen does not change, or the new screen itself, such as
  the bill, the posted count or the closed day.
- **Loading uses skeletons** shaped like the list or card that comes.
- **An unknown barcode** is named under the search box.

**Fixed in 3E**
- **A beep after each camera scan:** high when found, low when not. A USB scanner beeps by itself.
- **Nothing found on Sell offers "Add a product"** to those allowed to add one. It is a link, so Back
  returns to the cart as it was.

![Nothing found](golden-rules/rule3-not-found.png)

## 4. Design dialogs to yield closure

**Met**
- **A sale ends on its own screen:** the bill number, the change to give (large), Print bill, and New
  sale with the focus, so Enter starts the next one.
- **A day close ends with the day's paper:** counted, expected, the difference, and space to sign.
- **A stock count ends on a review** (what changes, by how much) before it is posted.
- **A purchase ends on a review** (lines, totals, costs that changed) before it is saved.
- **A return is one screen:** what comes back, the money, and Take back. It is short enough that the
  review is on the same screen.

**Fixed in 3E**
- **Send on WhatsApp** on the finished sale, when the bill names a customer with a mobile number (Q29).
  It opens WhatsApp on this device with the bill typed in; the cashier presses send.

![Sale done](golden-rules/rule4-sale-done.png)
![Count review](golden-rules/rule4-count-review.png)

## 5. Prevent errors

**Met**
- **Pay is disabled until the payments add up.** The reason is shown above it when a discount is too
  large.
- **Money fields take whole rupees only.** Touch devices get a number pad for cash.
- **Discounts can't be more than their amount** ("At most NPR 2,400").
- **Returns can't be more than what is left to return** on each line.
- **Clearing the cart asks first,** with Keep focused.
- **Deleting a photo and logging out everywhere ask first.**
- **Logging out is refused while bills are still waiting** to be sent.

**Fixed in 3E**
- **Cancelling a bill needs its number typed** (Q31). The whole number or its last part will do, in
  either kind of digits.

**Left as it is**
- **Selling past the recorded stock** is allowed and pointed out ("Stock: 1"), with no reason asked:
  the owner's decision P8. A shop's recorded stock is often behind what is on the shelf.
- **A manager PIN for large discounts** does not apply: there is only the Owner role for now
  (ADR 0007).

![Cancel a bill](golden-rules/rule5-cancel.png)

## 6. Permit easy reversal of actions

**Met**
- **Hold and recall** carts, kept on the device for 24 hours.
- **A cancelled bill stays,** with its number and the reason; nothing is deleted.
- **Returns and exchanges are one flow** from the bill.
- **Stock adjustments are entries in the history,** reversed by another entry (append-only).
- **The checkout goes back to the cart** with nothing lost (Esc or the back arrow).

**Fixed in 3E**
- **A removed cart line can be put back** for 5 seconds ("Removed Kurtha A-12. Undo", or Ctrl+Z). It
  comes back where it was, with its quantity and discount.

![Undo](golden-rules/rule6-undo.png)

## 7. Keep users in control

**Met**
- **Nothing prints by itself** unless this device turns on "Print the bill automatically" (off by default).
- **Nothing is sent by itself:** WhatsApp opens with the text, and the cashier presses send.
- **The cart can be changed** until Complete sale; the checkout returns to it.
- **Back always works:**
  - an open bill or purchase is in the address (`?bill=`, `?open=`);
  - details are their own pages;
  - Sell keeps its cart (on the device) when you leave and come back.
- **No surprise redirects.** The only one is to the login page when the session has ended, and it
  returns to the page you were on.

Checked by the rule 3 test: Back from Add a product lands on Sell with the cart as it was.

## 8. Reduce short-term memory load

**Met**
- **On Sell, the cart, the customer and the total are always on screen.** On a phone the bar at the
  bottom shows the items and the total.
- **The customer chip shows what they owe.**
- **Product tiles show price and stock left;** the picker shows stock for each size and colour.
- **A new purchase shows the last cost** of each item, and the review lists the costs that changed.
- **Bill numbers are shown with their date and time** in Bills, on the bill and in reports.

**Fixed in 3E**
- **Lists remember their search and filters** when you open something and come back: Bills,
  Products, Stock, Customers, Suppliers and Purchases. They are forgotten at logout, so the next person
  sees none of it, and on reload.

![List remembers](golden-rules/rule8-list-remembers.png)
![Customer chip](golden-rules/rule8-customer-chip.png)

## Tests

| What | Where |
| --- | --- |
| Undo, +/−, Ctrl+D, Recent, WhatsApp, Add a product, Back, remembered filters | `frontend/tests/e2e/golden-rules.spec.ts` |
| Typing the number to cancel | `frontend/tests/e2e/bills.spec.ts`, `features/bills/confirm.test.ts` |
| Undo and +/− in the cart, Recent | `features/sell/sell.test.ts` |
| The WhatsApp text and link | `components/ui/bill-text.test.ts` |
| Remembered filters | `lib/remembered-filters.test.ts` |
