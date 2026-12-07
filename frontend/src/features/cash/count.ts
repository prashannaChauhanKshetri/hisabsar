// Counting the drawer at closing (1E.2): notes one by one, coins as one amount (plan §12.7.9).

import type { NoteNprEnum } from '@/api/model';

export const NOTES: readonly NoteNprEnum[] = [1000, 500, 100, 50, 20, 10, 5];

/** How many of each note; null while the field is empty, which counts as none. */
export type NoteCounts = Record<NoteNprEnum, number | null>;

export const NO_NOTES: NoteCounts = {
  1000: null,
  500: null,
  100: null,
  50: null,
  20: null,
  10: null,
  5: null,
};

export function countedNpr(notes: NoteCounts, coinsNpr: number | null): number {
  return NOTES.reduce((sum, note) => sum + note * (notes[note] ?? 0), coinsNpr ?? 0);
}

export type Difference = { kind: 'match' } | { kind: 'short' | 'over'; amountNpr: number };

/** Counted against what Hisabsar expected. Any difference needs a reason (C4). */
export function differenceOf(countedNpr: number, expectedNpr: number): Difference {
  if (countedNpr === expectedNpr) return { kind: 'match' };
  return countedNpr < expectedNpr
    ? { kind: 'short', amountNpr: expectedNpr - countedNpr }
    : { kind: 'over', amountNpr: countedNpr - expectedNpr };
}
