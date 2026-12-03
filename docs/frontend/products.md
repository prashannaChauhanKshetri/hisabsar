# Products screens

## What

`src/features/products/`, at `/products`, `/products/new` and `/products/$productId`
(milestones 1A.4 and 1A.5 of [Phase 1](../plans/phase-1.md)).

| File                                      | Does                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| `ProductsScreen.tsx`                      | The list: search (name, code, fabric or a scanned barcode), category filter, "Load more"   |
| `ProductCard.tsx`                         | One product: code and fabric, name, category, sizes, colour swatches, price, stock         |
| `NewProductScreen.tsx`                    | Details, sizes × colours, then a price and opening stock per cell                          |
| `OptionPicker.tsx` / `CategorySelect.tsx` | Pick sizes, colours or a category, or add a new one without leaving the form               |
| `FabricInput.tsx`                         | The cloth (Cotton, Rayon, Georgette…): common ones suggested, any text accepted            |
| `VariantGrid.tsx`                         | The grid: colours down, sizes across                                                       |
| `variant-grid.ts`                         | The grid's rules as pure functions (cells, "same price for all", missing prices, payload)  |
| `ProductEditorScreen.tsx`                 | One product: tabs "Sizes and colours" and "Details"                                        |
| `VariantsTable.tsx`                       | Each variant's barcode, price, cost, stock, "on sale" and history; stacked rows on a phone |
| `VariantMoneyDialog.tsx`                  | Change a price (with a reason) or a cost                                                   |
| `VariantHistoryDrawer.tsx`                | One variant's stock movements and price changes                                            |
| `AddVariantsPanel.tsx`                    | New sizes or colours later, with the same grid                                             |
| `ProductDetailsForm.tsx`                  | Name, Nepali name, category, fabric, on sale                                               |
| `api.ts`                                  | Paged lists (products, movements, price changes) and cache updates after a save            |
| `components/ui/MoneyInput.tsx`            | Shared amount input: whole rupees, lakh grouping, never a fraction or negative             |

## Why it is built this way

- **One grid instead of a form per variant.** A design comes in sizes and colours. The owner fills
  a 3 × 4 grid once, the way the notebook already looks, and gets 12 variants with barcodes.
- **Fabric is free text with suggestions, not a managed list.** Customers ask for "cotton" or
  "georgette" by name, so it is searchable and shown on the card. A shop has a handful of fabrics
  and new ones are rare, so a settings screen for them would be overhead; the suggestions keep the
  spelling consistent. It is per design, not per variant: one design is cut from one cloth.
- **Save waits until every cell has a price** and says how many are missing (plan §12.5 rule 5:
  prevent errors). "Same price for all" fills the usual case in one step.
- **Opening stock is typed in the grid** (P7): the server records it as `OPENING` stock movements.
- **Sizes and colours show in the shop's order** (S, M, L), not in the order variants were made.
- **Cost price appears only with `cost_price.view`.** The route reads the session and passes
  `canSeeCost`, so the products feature never imports the auth feature. The server hides cost too.
- **The design code can be used once.** The server answers 409 `product_code_taken`, shown on the
  field. This also makes a repeated "Save" harmless: a second create with the same code is refused,
  so a double tap cannot create the product or its opening stock twice.
- **The list is a real `<ul>`,** so screen readers announce the count and tests can scope to one
  product.

- **A price change asks for a reason** and is kept forever (append-only price history, plus an
  audit log entry). Bills (from milestone 1C) store the price actually charged, so a change never alters an old bill.
- **Products and variants are switched off, never deleted** ("On sale"): bills and stock history
  still point at them.
- **Adding sizes or colours later reuses the grid.** Combinations the product already has show as
  "Already added", so only new cells need a price. The server refuses duplicates
  (`variant_exists`) as well.
- **Photos are per colour** (plan §12.7.4), plus "All colours". The list shows the all-colours
  photo, else the first colour's. Type and size (5 MB) are checked in the browser first, so a wrong
  file is refused before a slow upload; the server checks again and never trusts the file name.
- **Products switched off are kept** and listed under "Not on sale".
- **After a save the screen shows the server's answer at once** (the saved product goes into the
  query cache), instead of refetching.

## How

Add a size or colour from the form (type it, press Enter or "+"); new ones go to the end of the
shop's order. The demo seed (`make seed`) has S–XXL, Free size, six colours and three categories.

```bash
make db-up migrate seed
make e2e   # products.spec.ts and product-editor.spec.ts
```

## Questions

**Why can the design code not be edited?** It is printed on price tags and bills. Changing it would
make old tags and bills point at nothing.

**Where are stock adjustments?** On the Stock screen (plan §12.7.5), not here. The history drawer
already shows every movement, including sales once Sell exists.

**Why not one cost per cell?** Shops usually buy a design at one price. A different cost per
variant can be set later in the editor.
