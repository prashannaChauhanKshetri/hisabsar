# Glossary

One word per concept, everywhere: in code, UI text, docs and conversation (plan §12.5, rule 1).
The Nepali column is the UI wording and **needs sign-off by a native speaker** before Phase 1 ends.

| Term (code / English UI) | Nepali UI (draft) | Meaning |
| --- | --- | --- |
| Bill | बिल | The sales record printed for the customer. Never "invoice" or "receipt" in the UI. Printed "This is not a tax invoice". |
| Credit | उधारो (udhaaro) | Goods given now, paid later by a known customer. Tracked in the customer ledger. The English screens say **Credit**, never "udhaaro" (owner, 2026-12-08); the Nepali screens say उधारो. |
| Day close | दिन बन्द | End-of-shift cash count: expected vs counted cash, QR total check, variance with reason. |
| Register | काउन्टर | One paired counter device that bills (`R1`). Each register has its own bill sequence. |
| Outlet | पसल | A physical shop of a tenant. One per tenant for now. |
| Tenant | — (not shown in UI) | One shop business on Hisabsar, identified by its subdomain (`femina.hisabsar.com`). |
| BS | वि.सं. | Bikram Sambat, the Nepali calendar. Default date format in the UI: `2083 Mangsir 15`. |
| FY | आर्थिक वर्ष | Nepali fiscal year, Shrawan 1 to Ashadh end. Written `8283` in bill numbers for 2082/83. |
| NPR | NPR | Nepali rupees. Every amount in code, API and database is an integer number of whole rupees; no paisa (ADR 0009). Shown as `NPR 1,25,000`. |
| Variant | — | One sellable item: product × size × colour. Has its own barcode, price and stock. |
| Hold | होल्ड | A cart parked to serve another customer, recalled later. |
| Owner | मालिक | The role that holds every permission. The only role built so far (ADR 0007). |
