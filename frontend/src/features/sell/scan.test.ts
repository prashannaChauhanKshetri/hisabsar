import { describe, expect, it } from 'vitest';

import { createScanGate, frameArea, OUT_OF_VIEW_MS } from './scan';

describe('scan gate', () => {
  it('counts a tag once while it stays in view, and again after it was gone', () => {
    const passes = createScanGate();
    expect(passes('20000012', 0)).toBe(true);
    expect(passes('20000012', 900)).toBe(false);
    expect(passes('20000012', 1800)).toBe(false); // in view all along
    expect(passes('20000012', 1800 + OUT_OF_VIEW_MS)).toBe(true);
  });

  it('does not re-add two tags that are read in turn', () => {
    const passes = createScanGate();
    expect([passes('1111', 0), passes('2222', 100)]).toEqual([true, true]);
    expect([passes('1111', 200), passes('2222', 300)]).toEqual([false, false]);
  });
});

describe('frame area', () => {
  it('reads only what is inside the frame, also when the picture is cropped on screen', () => {
    // A phone held upright: a tall picture in a 4:3 box shows only its middle.
    expect(frameArea({ width: 720, height: 1280 }, { width: 400, height: 300 })).toEqual({
      x: 36,
      y: 505,
      width: 648,
      height: 270,
    });
    expect(frameArea({ width: 1280, height: 720 }, { width: 400, height: 300 })).toEqual({
      x: 208,
      y: 180,
      width: 864,
      height: 360,
    });
  });
});
