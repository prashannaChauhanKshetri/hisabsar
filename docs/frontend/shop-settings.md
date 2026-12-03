# Settings → Shop and This device

## What

Milestone 1C.2 of [Phase 1C](../plans/phase-1c-sell.md): what bills say about the shop, how they are
numbered and taxed, the shop's logo, and which counter a device is.

| File | Does |
| --- | --- |
| `features/shop/ShopSettingsPanel.tsx` | Loads `GET /shop`; loading and error states |
| `features/shop/ShopLogoCard.tsx` | Upload, change or remove the logo (`POST`/`DELETE /shop/logo`); saved at once |
| `features/shop/ShopDetailsForm.tsx` | Name, phone, registered name, PAN, address; VAT mode and rate, bill prefix, footer; one Save (`PATCH /shop`) |
| `features/shop/api.ts` | After a change: update the Shop cache, refresh the session (top bar) and the sign-in brand |
| `features/settings/ThisDevicePanel.tsx` | Pick this device's counter from `GET /registers` |
| `lib/device.ts` | The chosen counter, kept in localStorage (`hs-device`) |
| `features/auth/LoginScreen.tsx` | Shows the shop's name and logo from the public `GET /shop/brand` |

## Why it is built this way

- **The logo saves at once; the rest waits for Save.** Choosing a file is already a deliberate act,
  and a half-typed address should not reach the bills.
- **Only changed fields are sent.** An untouched bill prefix is never sent, so a shop whose prefix
  is fixed can still save its phone number.
- **The server owns two rules, the form repeats them for speed:** VAT needs a 9-digit PAN (a tax
  invoice must show it), and the prefix is fixed once the first bill exists (plan S2). The server's
  `pan_required` and `bill_prefix_locked` land on their own fields.
- **VAT is shown in percent, stored in basis points** (13.5 % = 1350), so no fractions reach the
  money maths.
- **The example bill number** (`FEM-R1-8384-000001`) uses this device's counter and the current
  fiscal year, and never breaks across lines.
- **The counter lives on the device, not the account.** Bill numbers belong to a counter (plan P4);
  the same login can sell on two devices, each with its own counter. If the chosen counter is
  turned off on the server, the panel says so and asks for another.
- **The sign-in page uses a public endpoint** that returns only the shop's name and logo, which are
  on its sign and bills anyway.
- **Touch mode:** Textarea and Autocomplete joined the 48 px override; the VAT rate has no stepper
  arrows (typed, and the arrows were too small to tap).

## How to test

- Unit: `ShopDetailsForm.test.tsx` (only changed fields, PAN rule, locked prefix, example number),
  `ThisDevicePanel.test.tsx` (choice remembered, counter gone).
- End to end: `tests/e2e/shop-settings.spec.ts`. Changes to the shared shop run in one device
  project only; screenshots `settings-shop`, `settings-shop-bills`, `settings-device` on all five.

## Questions

- **Who may change these?** `settings.edit` (Owner today). Picking the counter needs `sales.create`.
- **Does the logo print on the 80 mm bill?** Yes, from 1C.5, in black and white.
