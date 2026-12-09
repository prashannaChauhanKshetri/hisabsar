# The 8 golden rules

Ben Shneiderman's eight rules for interface design are the plan's acceptance criteria for every
screen (§12.5). Phase 3E checked each one against the app and filled the gaps. The full audit is
[`docs/golden-rules.md`](../golden-rules.md); this page explains the parts that are new, and why
they are built the way they are.

## What a person at the counter notices

| They do | The app | Rule |
| --- | --- | --- |
| Remove the wrong line | "Removed Kurtha A-12. **Undo**" for five seconds | 6, reversal |
| Scan, then press + | One more of what was just scanned | 2, shortcuts |
| Press Ctrl+D | The bill discount opens | 2 |
| Tap **Recent** | What this counter sold lately, newest first | 2 |
| Scan a tag with the camera | A short beep: high if found, low if not | 3, feedback |
| Search for something not in the shop | "Nothing matches", with **Add a product** | 3 |
| Finish a sale for a customer with a mobile | **Send on WhatsApp** beside Print bill | 4, closure |
| Cancel a bill | Type its number first (the last part, `42`, is enough) | 5, prevent errors |
| Filter Bills, open one, come back | The same search and filters | 8, memory |

## How

- **Undo** keeps the removed line in the cart's store (`removed`: the line, where it was, and the bill
  discount it took with it). A timer forgets it after 5 s. Putting it back is one store action, so it
  works offline.
- **+ and −** are one window key listener on Sell. It ignores keys typed into fields, except the search
  box while it is empty. That box is where the cursor waits after a scan, and a "+" typed there would
  find nothing anyway.
- **Recent** is a list of product ids in `localStorage`, moved to the front when a sale completes,
  at most 24. It lives on the device like held carts: no server call, so it works with no network.
- **The beep** is a 0.08 s tone from Web Audio. Where there is no sound, nothing happens and the
  message on screen still says what was found.
- **WhatsApp** uses a plain `https://wa.me/977…?text=…` link. The text is the printed bill's content,
  in English like the paper. Nothing is sent until the cashier presses send in WhatsApp, and no paid
  service or API key is involved (owner's decision Q29). Only Nepali mobile numbers (98…, 97…, 96…)
  get the button; WhatsApp cannot reach a landline.
- **Typing the number** compares what is typed with the bill number. Case, spaces, leading zeros and
  Nepali digits (४२) are all accepted, so it stops slips, not people.
- **Remembered filters** use `useRememberedState`, a `useState` whose value is also kept in a module
  map by name ("bills.period"). The map is in memory only: a reload starts clean, and logout clears it
  with the session.

## Why

- **Undo instead of "Are you sure?".** A question before every removal teaches people to click Yes
  without reading. Undo lets the common case (removing on purpose) be one tap, and the rare mistake
  costs one more.
- **Typed confirmation only where it is costly.** Cancelling a bill moves money and stock and cannot be
  taken back (the bill keeps its number, marked cancelled). Clearing a cart is cheap to redo, so it
  only asks once.
- **Shortcuts that don't fight the scanner.** A USB scanner types into the search box and presses
  Enter. Any shortcut that worked inside a non-empty search box would break a barcode containing that
  key, so + and − only act when the box is empty.
- **Memory, not URLs, for filters.** Putting every filter in the address would also make Back step
  through each filter change, which is not what people expect from Back on a phone. The open bill is
  in the address (Back closes it); the filters are remembered behind it.
- **Favourites were not built.** Someone would have to keep the list. Recent fills itself from sales,
  which is what favourites usually end up being.

## Insights

- **Most of the rules were already met** because the plan made them acceptance criteria from
  Phase 0. The audit found small, specific gaps, not a redesign.
- **Rules can conflict.** Rule 5 (prevent errors) pulls towards more confirmations, rule 2 (shortcuts)
  towards fewer steps. The balance used here: confirm only what cannot be undone, and make everything
  else undoable.
- **Every fix has a test** (`tests/e2e/golden-rules.spec.ts`), so a later change that removes Undo
  or breaks the + key fails CI instead of quietly breaking a rule.
