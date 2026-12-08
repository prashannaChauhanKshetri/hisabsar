import type { ReactNode } from 'react';

import type { By, Days, Preset } from './periods';

export const REPORTS = ['sales-summary', 'items', 'payments'] as const;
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
}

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
  shopName: string;
  periodText: string;
}
