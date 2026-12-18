import { useState } from 'react';
import { flushSync } from 'react-dom';

import type { LabelItem } from './Label';
import { useLabelPresets, type LabelPreset } from './presets';
import { PrintSheet } from './PrintSheet';

/** Shown in a preview and printed as the test label when there is nothing else to print. */
export const SAMPLE_LABEL: LabelItem = {
  variantId: 'sample',
  barcode: '20000000',
  name: 'Cotton kurta',
  code: 'A-12',
  size: 'M',
  colour: 'Maroon',
  priceNpr: 1500,
};

/**
 * Print labels at the preset's size. Render `sheet` anywhere: only it goes to the printer (see
 * labels.module.css); it is cleared after printing.
 */
export function useLabelPrint(preset: LabelPreset, shopName: string) {
  const [labels, setLabels] = useState<LabelItem[] | null>(null);
  const printOrientation = useLabelPresets((s) => s.printOrientation);

  const print = (items: LabelItem[]) => {
    if (items.length === 0) return;
    flushSync(() => {
      setLabels(items);
    });
    window.addEventListener(
      'afterprint',
      () => {
        setLabels(null);
      },
      { once: true },
    );
    window.print();
  };

  const sheet = labels ? (
    <PrintSheet
      labels={labels}
      preset={preset}
      shopName={shopName}
      orientation={printOrientation}
    />
  ) : null;
  return { print, sheet };
}
