import { sourceOf } from './scanner';

describe('sourceOf', () => {
  it('a code typed in a few milliseconds is a scanner', () => {
    expect(sourceOf([0, 4, 8, 12, 16, 20, 24, 28])).toBe('scanner');
  });

  it('a person typing is slower', () => {
    expect(sourceOf([0, 180, 350, 600, 790, 1000, 1210, 1400])).toBe('typed');
  });

  it('a short code is taken as typed: too few keys to tell', () => {
    expect(sourceOf([0, 2, 4])).toBe('typed');
    expect(sourceOf([])).toBe('typed');
  });
});
