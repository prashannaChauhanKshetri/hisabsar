# 1G: import products from a file

**Approved 2026-12-08** (answers to I1–I4 below). **Built** on `feat/import`. Milestone 1G of [Phase 1](phase-1.md),
added on 2026-12-03 (A15: "CSV and XLSX"). Femina has 200–1,000 designs, up to about 8,000 variants (A11),
and keeps stock in a notebook today (A8): typing them all in one by one would take days.

## What the owner can do

1. On Products, press **Import** and download the **template** (XLSX, or CSV).
2. Fill it in Excel or Google Sheets: **one row per size and colour** (see I2).
3. Upload it. Nothing is saved yet. Hisabsar shows a **preview**:
   - how many products, sizes and colours, and the opening stock it will add;
   - new categories, sizes and colours it will create;
   - every problem, with its row number and column ("Row 14, Price: must be a whole number").
4. Fix the file and upload again until there are no problems, then press **Import**. Everything is saved
   together, or nothing is (A15). The import can be sent again safely: it is saved once.
5. The new products appear in Products, get barcodes, and reach the counter's offline catalog on its next sync.
   Labels can be printed for them from Labels as usual.

## The file

| Column | Required | Example | Notes |
| --- | --- | --- | --- |
| Design code | yes | A-12 | The shop's code; rows with the same code are one product. |
| Name | yes | Cotton kurtha | On a design's first row; later rows of the same code may leave it empty, or must repeat it exactly. |
| Nepali name | no | सुती कुर्था | |
| Category | no | Kurtha | Created if new (I4). |
| Fabric | no | Cotton | |
| Size | no | M | Empty for products with one size. |
| Colour | no | Maroon | Empty for products with one colour. |
| Price | yes | 2450 | Whole rupees (ADR 0009); "2,450" and "NPR 2,450" are read too. |
| Cost | no | 1500 | Whole rupees. |
| Stock | no | 3 | Opening stock; empty means 0. |
| Barcode | no | 8901234567890 | A tag already printed (I3): digits only, up to 20, unique. Empty: Hisabsar makes one. |

- **XLSX:** the first sheet is read. **CSV:** UTF-8 (what Excel's "CSV UTF-8" and Google Sheets save), comma
  or semicolon. Headers are matched by name, in English or Nepali, in any order.
- **Limits:** 10,000 rows and 5 MB per file. Femina's whole catalog fits in one file.
- **Checked per row:** required columns; whole, non-negative numbers; name, category and fabric either empty or
  the same as on the design's first row; no size and colour twice for one product; lengths that fit the fields.

## How it is built

- **Backend** (`catalog`): `POST /catalog/imports/preview` (the file → the preview, saves nothing) and
  `POST /catalog/imports` (the file and a `clientUuid` → saved). Both read the file the same way, so the
  preview cannot differ from what is saved. Permission `catalog.edit`.
- **Saving** reuses the catalog services: products and variants, barcodes from the shop's sequence, and
  opening stock as `OPENING` stock movements (append-only). One transaction, bulk inserts, a fixed number of
  queries however long the file (a query-count test).
- **An `ImportBatch` record** (who, when, the file's name and checksum, how many products) is the idempotency
  key and the source of the opening-stock movements, so stock history says "Opening stock, import of 8 Poush".
  An audit entry is written too.
- **Safety:** XLSX is read with `openpyxl` in read-only mode, with `defusedxml` against XML attacks (new
  dependencies); formulas are read as their saved values; size limits apply before parsing.
- **Frontend** (`features/products`): an Import page with the template links, the upload area, the preview
  (summary cards, the problems in a table, the first rows as they will be saved), and Import. Light and
  dark, touch, phone, `en` and `ne`.
- **Tests:** good files in both formats, every kind of row problem, a retry saving nothing twice, another
  shop, permission, query count with 10 and 1,000 rows, a 10,000-row file in time, and e2e upload →
  preview → fix → import → the product in Products and in Sell.
- **Diagrams:** ER and class (`IMPORT_BATCH`), an activity diagram for the import.

## As built

- **Endpoints:** `GET /products/import/template?kind=xlsx|csv`, `POST /products/import/preview` and
  `POST /products/import` (`?format=` is taken by DRF, hence `kind`). Problems are listed up to 500, and the
  preview shows the first 50 rows without problems.
- **Stock history** shows the import's movements as "Opening stock"; naming the import there ("import of
  8 Poush") is left for later. The movements carry the batch as their source, so it can be added without
  a migration.
- **Tests:** 19 backend tests; the time and query-count test imports 8,000 sizes and colours (Femina's whole
  catalog, A11) after a small warm-up import, and a file over 10,000 rows is refused. The e2e checks the
  product in Products, not in Sell.
- **Screen:** after a preview the page scrolls to it, and problems come first.

## Decisions by the owner (2026-12-08)

| # | Question | Decision |
| --- | --- | --- |
| I1 | A design code in the file **already exists** in Hisabsar. What happens? | **Add only what is new** (as recommended): new sizes and colours are added to the product, with their stock; sizes and colours it already has are left as they are and listed in the preview as "already there". Changing prices or stock by file can come later. |
| I2 | How is the file laid out? | **One row per size and colour** (as recommended) (A-12 M Maroon, A-12 L Maroon, …). It is what any spreadsheet can sort and filter, and a product with one size is just one row. |
| I3 | Barcodes: are there tags already printed with barcodes that must be kept? | **Yes: an optional Barcode column.** Digits only (Code 128, A4), up to 20, unique in the file and the shop. An empty cell gets a new barcode from the shop's sequence, which from now on skips any number already in use, so a kept barcode can never be handed out again. |
| I4 | The file names a category, size or colour that Hisabsar does not have. | **Create it** (as recommended), and show it in the preview as new, so a typing mistake ("Maroom") is seen before importing. |

## Not in 1G

- Updating prices, costs or stock of existing variants by file (a stock count is planned for Phase 2).
- Photos by file.
- Exporting the catalog to a file (comes with reports, Phase 2).
