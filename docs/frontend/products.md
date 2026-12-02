# Products screens

## What

`src/features/products/`, at `/products` and `/products/new` (milestone 1A.4a of
[Phase 1](../plans/phase-1.md)).

| File | Does |
| --- | --- |
| `ProductsScreen.tsx` | The list: search (name, design code or a scanned barcode), category filter, "Load more" |
| `ProductCard.tsx` | One product: code, name, category, sizes, colour swatches, price range, stock |
| `NewProductScreen.tsx` | Details, sizes × colours, then a price and opening stock per cell |
| `OptionPicker.tsx` / `CategorySelect.tsx` | Pick sizes, colours or a category, or add a new one without leaving the form |
| `VariantGrid.tsx` | The grid: colours down, sizes across |
| `variant-grid.ts` | The grid's rules as pure functions (cells, "same price for all", missing prices, payload) |
| `api.ts` | `useProductPages`: the generated `productsList` call, page by page |
| `components/ui/MoneyInput.tsx` | Shared amount input: whole rupees, lakh grouping, never a fraction or negative |

## Why it is built this way

- **One grid instead of a form per variant.** A design comes in sizes and colours. The owner fills
  a 3 × 4 grid once, the way the notebook already looks, and gets 12 variants with barcodes.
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

## How

Add a size or colour from the form (type it, press Enter or "+"); new ones go to the end of the
shop's order. The demo seed (`make seed`) has S–XXL, Free size, six colours and three categories.

```bash
make db-up migrate seed
make e2e   # tests/e2e/products.spec.ts: add a product, find it, duplicate code, touch targets
```

## Questions

**Why is there no edit screen yet?** Editing, price changes with a reason, adding sizes or colours
later and the stock history come in 1A.4b.

**Why not one cost per cell?** Shops usually buy a design at one price. A different cost per
variant can be set later in the editor.
