import { createPortal } from 'react-dom';

import { Label, type LabelItem } from './Label';
import classes from './labels.module.css';
import { pageSizeMm, rows, type LabelPreset, type PrintOrientation } from './presets';

interface PrintSheetProps {
  labels: LabelItem[];
  preset: LabelPreset;
  shopName: string;
  orientation?: PrintOrientation;
}

/**
 * What the printer receives: rows of labels, one row per page, each page sized to a row on the
 * roll. Hidden on screen. Rendered next to the app (a portal into <body>), so print CSS can hide
 * everything else.
 *
 * `@page` intentionally sets only `margin: 0` (omitting `size:`), because `@page { size: W H }`
 * with `width > height` forces Chrome into Landscape and hides its Layout control—causing macOS
 * CUPS thermal drivers to rotate horizontal labels 90° into vertical print.
 */
export function PrintSheet({ labels, preset, shopName, orientation = 'normal' }: PrintSheetProps) {
  const page = pageSizeMm(preset);
  const rotated = orientation === 'rotate90';
  const sheetWidth = rotated ? page.height : page.width;
  const sheetHeight = rotated ? page.width : page.height;

  return createPortal(
    <div data-print-root className={classes.printRoot}>
      <style>{'@page { margin: 0; }'}</style>
      {rows(labels, preset.columns).map((row, i) => {
        const items = row.map((item, j) => (
          <Label
            key={`${item.variantId}-${String(j)}`}
            item={item}
            preset={preset}
            shopName={shopName}
          />
        ));

        return (
          <div
            key={i}
            className={classes.page}
            style={{
              width: `${String(sheetWidth)}mm`,
              height: `${String(sheetHeight)}mm`,
              ...(rotated ? { position: 'relative' } : { gap: `${String(preset.gapMm)}mm` }),
            }}
          >
            {rotated ? (
              <div
                className={classes.row}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: `${String(page.width)}mm`,
                  height: `${String(page.height)}mm`,
                  gap: `${String(preset.gapMm)}mm`,
                  transformOrigin: 'top left',
                  transform: `translateX(${String(page.height)}mm) rotate(90deg)`,
                }}
              >
                {items}
              </div>
            ) : (
              items
            )}
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
