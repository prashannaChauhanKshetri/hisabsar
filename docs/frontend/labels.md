# Labels (price tags with barcodes)

## What

`src/features/labels/`, at `/labels` (milestone 1B of [Phase 1](../plans/phase-1.md)). Choose
variants, set how many labels of each, pick a label size, check the preview at real size, print.

| File                                  | Does                                                                                    |
| ------------------------------------- | --------------------------------------------------------------------------------------- |
| `LabelsScreen.tsx`                    | The screen: picker, "To print" list, label size, preview, print buttons, shortcuts      |
| `ItemPicker.tsx`                      | Newest products, or found by name, design code or barcode; "Add" per variant, "Add all" |
| `PrintQueue.tsx`                      | The "To print" list: how many of each, remove, clear                                    |
| `queue.ts`                            | The list's rules as pure functions (start count, no duplicates, expand to labels)       |
| `presets.ts`                          | Label sizes (built-in and custom), saved on this device; page size and bar width maths  |
| `PresetDialog.tsx`                    | New or edit a custom size: mm, labels across, gap, what each label shows                |
| `Label.tsx`                           | One label in millimetres, used by both the preview and the printer                      |
| `PrintSheet.tsx`, `labels.module.css` | What the printer receives: one page per row of labels, everything else hidden           |
| `lib/code128.ts`                      | Our Code 128 encoder (no runtime dependency), checked bar for bar against JsBarcode     |
| `components/ui/Barcode.tsx`           | A barcode as SVG, black on white, sharp edges at any size                               |

## Why it is built this way

- **Sizes are saved on the device, not the server.** A label printer is plugged into one computer;
  its roll size belongs to that computer, like the calendar choice (ADR 0008). It also means the
  screen needs nothing from the server except the product search. Two sizes are built in
  (38 × 25, 50 × 25, and 70 × 30 mm, the usual rolls) and cannot be changed or deleted; custom sizes can.
- **Our own Code 128 encoder.** The barcode is 8 digits, so the encoder uses code set C (two
  digits per symbol), which gives the shortest, widest-barred code for a small label. About 60
  lines, no runtime library. A unit test compares every bar with JsBarcode (a dev dependency only).
- **The barcode is always printed;** the other fields are optional. A tag without a barcode cannot
  be scanned at the counter (milestone 1C).
- **A warning when bars get too thin.** The thinnest bar is (label width − 3 mm margin) ÷ 99
  modules. Below 0.25 mm cheap scanners start to miss, so the screen says so before printing
  (a 25 mm label gives 0.22 mm).
- **A new line starts at the stock on hand** (one tag per piece on the shelf), at least 1. The owner
  can change it. A variant is listed once; adding it again does nothing.
- **Printing uses the browser's print window,** with `@page { margin: 0; }` (without locking `@page size`,
  so Chrome does not force `width > height` labels into Landscape on thermal printers) and every other
  part of the app hidden. A **Print orientation** option lets drivers that only accept vertical
  paper rotate the sheet 90°. "Print a test label" prints one, to check alignment before a full roll.
- **A scanned barcode plus Enter adds that variant** straight to the list, so damaged tags can be
  reprinted by scanning a good one.
- **Variants that are not on sale are not offered:** tags are for things on the shelf.

## How

1. Search or scroll the newest products; press "+" on a variant, or "Add all" for a product.
2. Change the counts in "To print" if needed.
3. Pick the label size, or "+" to make one (name, width, height, labels across, gap, fields).
4. Check the preview, then "Print a test label" once per new roll, then "Print N labels".
5. In the print window choose the label printer, match the paper size to your label, margins "None", scale 100%.

Shortcuts (desktop): `/` goes to the search; Ctrl+P / ⌘P prints the list instead of the page.

```bash
make e2e   # labels.spec.ts: print is stubbed and counts the labels on the sheet
```

## Questions

**Can two shop computers share label sizes?** Not yet; each makes its own. If shops ask, the sizes
can move into the shop's settings on the server without changing the screen.

**Why is the preview not exactly the printed size on my screen?** Browsers draw 1 mm as 3.78 CSS
pixels; screens differ in pixel density, so it is close, not exact. The test label is exact.

**How do I print two labels side by side?** Make a custom size with "Labels across" set to 2 and the
gap between labels from the roll's packaging. Each printed page is then one row of two labels.
