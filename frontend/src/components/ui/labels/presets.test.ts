import { act } from '@testing-library/react';

import {
  BUILT_IN_PRESETS,
  MIN_MODULE_MM,
  moduleWidthMm,
  pageSizeMm,
  rows,
  useLabelPresets,
  type LabelPreset,
} from './presets';

const [small, wide, large] = BUILT_IN_PRESETS as [LabelPreset, LabelPreset, LabelPreset];
const twoUp: LabelPreset = { ...small, id: 'two-up', name: '2-up', columns: 2, gapMm: 2 };

describe('label presets', () => {
  afterEach(() => {
    act(() => {
      useLabelPresets.setState({ custom: [], selectedId: small.id, printOrientation: 'normal' });
    });
  });

  it('a printed page is one row of labels across the roll', () => {
    expect(pageSizeMm(small)).toEqual({ width: 38, height: 25 });
    expect(pageSizeMm(large)).toEqual({ width: 70, height: 30 });
    expect(pageSizeMm(twoUp)).toEqual({ width: 78, height: 25 }); // 38 + 2 + 38
  });

  it('our 8-digit barcodes scan on both built-in sizes', () => {
    expect(moduleWidthMm(small, '20000001')).toBeGreaterThanOrEqual(MIN_MODULE_MM);
    expect(moduleWidthMm(wide, '20000001')).toBeGreaterThan(moduleWidthMm(small, '20000001'));
    // A 20 mm label would be too narrow: the page warns about it.
    expect(moduleWidthMm({ ...small, widthMm: 20 }, '20000001')).toBeLessThan(MIN_MODULE_MM);
  });

  it('groups labels into rows of the roll width', () => {
    expect(rows([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
    expect(rows([1, 2], 1)).toEqual([[1], [2]]);
  });

  it('saves custom sizes, selects them, and never changes a built-in', () => {
    const { save, remove } = useLabelPresets.getState();
    act(() => {
      save(twoUp);
    });
    expect(useLabelPresets.getState()).toMatchObject({ custom: [twoUp], selectedId: 'two-up' });

    act(() => {
      save({ ...small, widthMm: 99 });
    });
    expect(useLabelPresets.getState().custom).toEqual([twoUp]);

    act(() => {
      remove('two-up');
    });
    expect(useLabelPresets.getState()).toMatchObject({ custom: [], selectedId: small.id });
  });

  it('saves the print orientation on the device', () => {
    expect(useLabelPresets.getState().printOrientation).toBe('normal');
    act(() => {
      useLabelPresets.getState().setPrintOrientation('rotate90');
    });
    expect(useLabelPresets.getState().printOrientation).toBe('rotate90');
  });
});
