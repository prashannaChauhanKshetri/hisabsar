import { createPortal } from 'react-dom';

import { Label, type LabelItem } from './Label';
import classes from './labels.module.css';
import { pageSizeMm, rows, type LabelPreset } from './presets';

interface PrintSheetProps {
  labels: LabelItem[];
  preset: LabelPreset;
  shopName: string;
}

/**
 * What the printer receives: rows of labels, one row per page, each page exactly the size of a row
 * on the roll. Hidden on screen. Rendered next to the app (a portal into <body>), so print CSS can
 * hide everything else.
 */
export function PrintSheet({ labels, preset, shopName }: PrintSheetProps) {
  const page = pageSizeMm(preset);
  return createPortal(
    <div data-print-root className={classes.printRoot}>
      <style>{`@page { size: ${String(page.width)}mm ${String(page.height)}mm; margin: 0; }`}</style>
      {rows(labels, preset.columns).map((row, i) => (
        <div
          key={i}
          className={classes.page}
          style={{
            width: `${String(page.width)}mm`,
            height: `${String(page.height)}mm`,
            gap: `${String(preset.gapMm)}mm`,
          }}
        >
          {row.map((item, j) => (
            <Label
              key={`${item.variantId}-${String(j)}`}
              item={item}
              preset={preset}
              shopName={shopName}
            />
          ))}
        </div>
      ))}
    </div>,
    document.body,
  );
}
