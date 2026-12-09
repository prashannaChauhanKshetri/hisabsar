import type { ReactNode } from 'react';

import type { By, Days, Preset } from '@/components/report/periods';

export const REPORTS = [
  'sales-summary',
  'items',
  'payments',
  'slow-movers',
  'stock-value',
  'purchases',
] as const;
export type ReportKey = (typeof REPORTS)[number];

/** The address keeps the report and its period, so a report can be bookmarked or shared. */
export interface ReportSearch {
  report?: ReportKey | undefined;
  period?: Preset | undefined;
  /** Only for `period: 'custom'`: AD days, as the API takes them. */
  from?: string | undefined;
  to?: string | undefined;
  by?: By | undefined;
  group?: Group | undefined;
  /** Slow movers: nothing sold for this many days. */
  days?: SlowDays | undefined;
}

export const SLOW_DAYS = [30, 60, 90] as const;
export type SlowDays = (typeof SLOW_DAYS)[number];

export const GROUPS = ['product', 'size', 'colour', 'category'] as const;
export type Group = (typeof GROUPS)[number];

/** What every report gets from the screen. */
export interface ReportProps {
  days: Days;
  by: By;
  /** The chosen days can be asked for (a custom period may not). */
  valid: boolean;
  /** Why not, in words, shown under the controls. */
  problem: string | null;
  /** The period (and its days): every report starts its row of controls with it. */
  controls: ReactNode;
  /** By day or by month, for reports over time. */
  rowsControl: ReactNode;
  /** Design, size, colour or category, for reports of items. */
  group: Group;
  groupControl: ReactNode;
  /** Slow movers: 30, 60 or 90 days, and the control that chooses it. */
  slowDays: SlowDays;
  slowDaysControl: ReactNode;
  /** Cost columns are shown (and stock value opens) only with `cost_price.view`. */
  canSeeCost: boolean;
  shopName: string;
  periodText: string;
  /** Today, for reports of today's stock. */
  todayText: string;
}
