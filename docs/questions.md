# Open questions

Business, tax and payment rules are never invented in code (plan §0, rule 5). Each question
lists who answers it and what is blocked until then. Move answered questions to the bottom with the
answer and date, and record anything significant as an ADR.

## Open

| # | Question | Who answers | Blocks |
| --- | --- | --- | --- |
| Q1 | Are the Nepali UI strings and glossary terms (`docs/glossary.md`) correct and natural for shop staff? | Native speaker / Femina owner | End of Phase 1 |
| Q2 | In what format is Femina's current stock kept (Excel, notebook, other software), and roughly how many variants? | Femina owner | Opening-stock import (Phase 1) |
| Q3 | Does Femina give udhaaro, and to how many customers? | Femina owner | Udhaaro payment method priority |
| Q4 | Does Femina take stitching orders that need tracking? | Femina owner | Scope of Phase 1 / backlog |
| Q5 | Which label size and label printer model, and which receipt printer model? | Femina owner | Label presets, receipt layout |
| Q6 | Online catalog: show prices, or "ask for price"? | Femina owner | Phase 4 storefront |
| Q7 | Barcode format: Code 128 (simpler) or an internal EAN-13 range (wider scanner support)? | Developer + owner, after testing their scanner | Barcode generation (Phase 1) |
| Q8 | Which BS calendar source is authoritative for 2083 onward month lengths? The library matches every New Year and Shrawan 1 checked for 2080–2083; month lengths beyond that are not yet checked. | Developer (check against the government calendar) | `lib/calendar` fixtures |
| Q9 | `nepali-date-converter` only knows BS 2000–2090 (about AD 2033). Update or replace it before then. | Developer | Dates after BS 2090 |
| Q10 | VAT rounding to whole rupees per line (ADR 0009). Confirm with the shop's accountant that this matches how VAT bills are currently computed. | Femina owner / accountant | VAT on bills (Phase 1) |

## Answered

| # | Question | Answer | Date |
| --- | --- | --- | --- |
| A1 | Which roles do we build first? | Owner only; Cashier and Manager later (ADR 0007). | 2026-12-02 |
| A2 | Paisa or rupees? | Whole rupees everywhere, shown as `NPR 1,25,000` (ADR 0009). | 2026-12-02 |
| A3 | Which calendar? | BS, AD or both, chosen per device; BS by default (ADR 0008). | 2026-12-02 |
