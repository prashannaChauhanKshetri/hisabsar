import { render } from '@testing-library/react';

import type { LabelItem } from './Label';
import { BUILT_IN_PRESETS, type LabelPreset } from './presets';
import { PrintSheet } from './PrintSheet';

const ITEM: LabelItem = {
  variantId: 'v-1',
  barcode: '20000001',
  name: 'Cotton kurta',
  code: 'A-12',
  size: 'M',
  colour: 'Maroon',
  priceNpr: 1500,
};

const PRESET_70X30 = BUILT_IN_PRESETS.find((p) => p.id === 'builtin-70x30');
if (!PRESET_70X30) throw new Error('Missing builtin-70x30 preset');
const preset70x30: LabelPreset = PRESET_70X30;

describe('PrintSheet', () => {
  it('omits @page size so Chrome does not force Landscape on thermal printers', () => {
    render(<PrintSheet labels={[ITEM]} preset={preset70x30} shopName="Femina" />);

    const root = document.querySelector('[data-print-root]');
    expect(root).not.toBeNull();
    const style = root?.querySelector('style')?.textContent ?? '';
    expect(style).toBe('@page { margin: 0; }');
    expect(style).not.toContain('size:');

    const page = root?.children[1] as HTMLElement | undefined;
    expect(page?.style.width).toBe('70mm');
    expect(page?.style.height).toBe('30mm');
  });

  it('swaps page dimensions and rotates 90° when orientation is rotate90', () => {
    render(
      <PrintSheet labels={[ITEM]} preset={preset70x30} shopName="Femina" orientation="rotate90" />,
    );

    const root = document.querySelector('[data-print-root]');
    const page = root?.children[1] as HTMLElement | undefined;
    expect(page?.style.width).toBe('30mm');
    expect(page?.style.height).toBe('70mm');

    const rotatedRow = page?.firstElementChild as HTMLElement | null;
    expect(rotatedRow?.style.width).toBe('70mm');
    expect(rotatedRow?.style.height).toBe('30mm');
    expect(rotatedRow?.style.transform).toBe('translateX(30mm) rotate(90deg)');
  });
});
