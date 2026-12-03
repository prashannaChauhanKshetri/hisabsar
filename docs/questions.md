# Open questions

Business, tax and payment rules are never invented in code (plan §0, rule 5). Each question
lists who answers it and what is blocked until then. Move answered questions to the bottom with the
answer and date, and record anything significant as an ADR.

## Open

| # | Question | Who answers | Blocks |
| --- | --- | --- | --- |
| Q1 | Are the Nepali UI strings and glossary terms (`docs/glossary.md`) correct and natural for shop staff? | Native speaker / Femina owner | End of Phase 1 |
| Q6 | Online catalog: show prices, or "ask for price"? | Femina owner | Phase 4 storefront |
| Q8 | Which BS calendar source is authoritative for 2083 onward month lengths? The library matches every New Year and Shrawan 1 checked for 2080–2083; month lengths beyond that are not yet checked. | Developer (check against the government calendar) | `lib/calendar` fixtures |
| Q9 | `nepali-date-converter` only knows BS 2000–2090 (about AD 2033). Update or replace it before then. | Developer | Dates after BS 2090 |
| Q10 | Femina is PAN-registered. Confirm with the accountant that it must not charge VAT (the setting defaults to "no VAT"), and, for VAT-registered shops later, that per-line rounding to whole rupees (ADR 0009) is acceptable. | Femina owner / accountant | Turning VAT on for any shop |

## Answered

| # | Question | Answer | Date |
| --- | --- | --- | --- |
| A1 | Which roles do we build first? | Owner only; Cashier and Manager later (ADR 0007). | 2026-12-02 |
| A2 | Paisa or rupees? | Whole rupees everywhere, shown as `NPR 1,25,000` (ADR 0009). | 2026-12-02 |
| A3 | Which calendar? | BS, AD or both, chosen per device; BS by default (ADR 0008). | 2026-12-02 |
| A4 | Barcode format? | Code 128. | 2026-12-02 |
| A5 | Label size? | Owner/user chooses: presets (38×25, 50×25) plus custom. | 2026-12-02 |
| A6 | Bill printer? | 80 mm thermal. | 2026-12-02 |
| A7 | VAT? | A shop setting the owner chooses (none / included in price / added on top). Femina is PAN-registered, so "none" is the default. | 2026-12-02 |
| A8 | Current stock records? | Notebook / not recorded: opening stock is entered in the product screen (import added later, A15). | 2026-12-02 |
| A9 | Udhaaro? | No. Phase 1 takes cash and QR only. | 2026-12-02 |
| A10 | Stitching orders? | No. | 2026-12-02 |
| A11 | Catalog size? | 200–1,000 designs (up to about 8,000 variants). | 2026-12-02 |
| A12 | QR payment check? | A single tick, no transaction digits: the QR is printed on the counter. Day close compares the QR total with the merchant app. | 2026-12-02 |
| A13 | Sell decisions S1–S8 (`plans/phase-1c-sell.md`)? | All as recommended. VAT mode **and rate** are shop settings; no VAT by default, and then the bill is an **Estimate** ("This is not a tax invoice"). | 2026-12-03 |
| A14 | Barcode scanner at the counter? | **The phone camera for now; a hardware scanner later.** The cashier finds items by search and tap, or scans a tag with the phone. A scanner added later types into the same search box. | 2026-12-03 |
| A15 | Import products from a file? | **Yes: CSV and XLSX** (changes A8). Its own milestone, 1G. | 2026-12-03 |
| A16 | Money reports? | **More money insights for the owner** (and admins later). Every sale stores what is needed from 1C on; the screens come in Phase 2. | 2026-12-03 |
| A17 | App language? | **English.** Nepali is chosen per device in Settings → Display; no quick switch in the top bar or on the login page. | 2026-12-03 |
| A18 | Logo? | The designer's bookmark S, **recoloured to teal and gold**, English lockup only (ADR 0012). | 2026-12-03 |
