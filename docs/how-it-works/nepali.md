# Nepali, Nepali digits and BS dates

Hisabsar has three display settings per device, in Settings → Display: the **language** (English or
Nepali), the **calendar** (BS, AD or both) and **Nepali digits** (१२३ instead of 123). They combine
freely: a cashier may read Nepali labels with Latin digits, or English labels with BS dates.
Phase 3C checked that every screen honours all three, fixed what did not, and added tests so it
stays that way.

## 1. Where each kind of text comes from

| What is shown | Made by | Follows |
| --- | --- | --- |
| Labels, buttons, sentences | `t('key')` from `locales/en.ts` or `ne.ts` | language |
| A number inside a sentence ("७ दिन") | the `{{count}}` in the string | digits |
| Money ("NPR १,२५,०००") | `MoneyText`, `formatNpr` | digits |
| A date ("२०८३ मंसिर २३") | `DateText`, `formatDate` | calendar, language, digits |
| A time ("१४:०५") | `formatTime` | digits |
| A count on its own (stock "८") | `useDigits()` | digits |
| What the shop typed: names, colours, notes | the data | nothing: shown as typed |
| Codes: bill numbers, barcodes, phone and PAN numbers | the data | nothing: shown as typed |
| Printed bills, labels and day papers | fixed English | nothing: always English |

The last three rows are on purpose. A product called "Indian Kurtha" is that product's name. A
barcode is read by a scanner, and a bill number is quoted over the phone, so they keep the digits
they were made with. Printed pages are English because the printer and the customer expect one
fixed form.

## 2. What the audit found, and the fixes

The check below opened every screen in Nepali with Nepali digits, on the phone and the laptop.

- **Printed bills showed `bill.item` instead of "Item".** Since 3B, only the language in use is
  downloaded. Printed pages are always English, so in Nepali there was no English to print with.
  Now the app also fetches English after the first screen when it runs in Nepali, about 20 KB.
  The service worker keeps it, so printing still works offline.
- **Numbers inside sentences stayed in English digits.** "१४:३८ · 1 थान", "7 दिन", "30 दिनदेखि".
  i18next now runs every number put into a string through one formatter that follows the setting.
  Fixed numbers that were typed into strings ("7 दिन") became placeholders (`{{count}} दिन`).
- **Times stayed in English digits** on Bills, Cash, the cash book and the report print.
  `formatTime` now takes the setting, like `formatDate` and `formatNpr`.
- **Counts on their own** (stock on hand, pieces in a purchase, bills today, a filter's count) were
  drawn as raw numbers. They now go through `useDigits()`.
- **The password field's eye button** was read aloud in English ("Toggle password visibility"), a
  default from the component library. It now has a Nepali label.

## 3. Rules for new screens

1. Every word goes through `t()`. Never write a number into a Nepali string: use `{{count}}`.
2. Money through `MoneyText`/`formatNpr`, dates through `DateText`/`formatDate`, times through
   `formatTime(date, { nepaliDigits })`, counts through `useDigits()`.
3. Mark codes the shop typed or a machine reads with `translate="no"` (a standard HTML attribute:
   "do not translate this").
4. Mark printed layouts with `lang="en"`, and pass `latinDigits: true` to any `t()` with a number
   inside them.

## 4. The tests that hold this

- `frontend/src/locales/ne.test.ts`: an English word in a Nepali string fails. So does a string copied
  from `en.ts` and never translated. Words kept in English on purpose (QR, Fonepay, NPR, Excel,
  file types, keyboard keys) are listed, each with its reason.
- `frontend/tests/e2e/nepali.spec.ts`: 32 screens (with a product, a customer and a supplier) on the
  phone and the laptop, each with a screenshot for review. It reads the page as shown and fails on
  English digits in counts, money, times or plain numbers, on an English string or a translation key
  shown in Nepali, and on an English sentence in a field hint or a spoken button name. Codes are
  recognised by their shape (FEM-R1-8384-000123) or by `translate="no"`.
- `frontend/src/lib/calendar.test.ts` and `frontend/src/app/i18n.test.ts`: times and numbers in
  sentences switch digits; printed pages keep English digits.

## Insights

- **Test what the user sees, not what the code says.** A search of the code for dates formatted by
  hand found one place. Reading the rendered screens found five kinds of problem, most of them
  numbers that never looked like dates or money.
- **A saving in one place can break another.** Downloading one language (3B) was right, but printed
  pages quietly depended on English always being there. The Nepali check found it, because it is
  the first test to print in Nepali.
- **Data is not interface.** The hardest part of the check was not finding English. It was telling
  the shop's own words ("Maroon", "Sita Sharma") from the app's. The answer was to mark codes in the
  HTML and to compare only against the app's own strings.
