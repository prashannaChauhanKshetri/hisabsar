import { describe, expect, it } from 'vitest';

import { changeOf, homePeriod, niceCeiling, shareOf } from './periods';

// 2026-12-08 12:00 in Nepal = 2083 Mangsir 22.
const NOW = new Date('2026-12-08T06:15:00Z');

describe('homePeriod', () => {
  it('gives today, yesterday and the last 7 days, both ends included', () => {
    expect(homePeriod('today', NOW, 'bs')).toEqual({
      firstDay: '2026-12-08',
      lastDay: '2026-12-08',
      days: 1,
    });
    expect(homePeriod('yesterday', NOW, 'bs')).toEqual({
      firstDay: '2026-12-07',
      lastDay: '2026-12-07',
      days: 1,
    });
    expect(homePeriod('week', NOW, 'bs')).toEqual({
      firstDay: '2026-12-02',
      lastDay: '2026-12-08',
      days: 7,
    });
  });

  it('gives this month so far, in BS or AD', () => {
    // Mangsir 1 2083 = 17 Nov 2026.
    expect(homePeriod('month', NOW, 'bs')).toEqual({
      firstDay: '2026-11-17',
      lastDay: '2026-12-08',
      days: 22,
    });
    expect(homePeriod('month', NOW, 'ad')).toEqual({
      firstDay: '2026-12-01',
      lastDay: '2026-12-08',
      days: 8,
    });
  });

  it('uses the Nepal date, whatever the device zone', () => {
    // 20:00 UTC on 7 Dec is already 8 Dec in Nepal.
    expect(homePeriod('today', new Date('2026-12-07T20:00:00Z'), 'bs').firstDay).toBe('2026-12-08');
  });
});

describe('changeOf', () => {
  it('rounds to whole percent and says which way', () => {
    expect(changeOf(1500, 1000)).toEqual({ direction: 'up', percent: 50 });
    expect(changeOf(667, 1000)).toEqual({ direction: 'down', percent: 33 });
    expect(changeOf(1001, 1000)).toEqual({ direction: 'same', percent: 0 });
  });

  it('has nothing to say when there was nothing before', () => {
    expect(changeOf(1500, 0)).toBeNull();
    expect(changeOf(0, -200)).toBeNull();
  });
});

describe('shareOf and niceCeiling', () => {
  it('splits a whole into whole percent', () => {
    expect(shareOf(2450, 3450)).toBe(71);
    expect(shareOf(-100, 3450)).toBe(0);
    expect(shareOf(100, 0)).toBe(0);
  });

  it('rounds the top of the scale to a readable number', () => {
    expect(niceCeiling(0)).toBe(0);
    expect(niceCeiling(3450)).toBe(4000);
    expect(niceCeiling(59_580)).toBe(60_000);
    expect(niceCeiling(21_000)).toBe(25_000);
    expect(niceCeiling(48_000)).toBe(50_000);
    expect(niceCeiling(100_000)).toBe(100_000);
  });
});
