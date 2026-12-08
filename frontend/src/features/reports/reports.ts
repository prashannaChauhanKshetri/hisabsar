import type { ReactNode } from 'react';

import type { By, Days, Preset } from './periods';

export const REPORTS = ['sales-summary', 'payments'] as const;
export type ReportKey = (typeof REPORTS)[number];

/** The address keeps the report and its period, so a report can be bookmarked or shared. */
export interface ReportSearch {
  report?: ReportKey | undefined;
  period?: Preset | undefined;
  /** Only for `period: 'custom'`: AD days, as the API takes them. */
  from?: string | undefined;
  to?: string | undefined;
  by?: By | undefined;
}

/** What every report gets from the screen. */
export interface ReportProps {
  days: Days;
  by: By;
  /** The chosen days can be asked for (a custom period may not). */
  valid: boolean;
  /** Why not, in words, shown under the controls. */
  problem: string | null;
  controls: ReactNode;
  shopName: string;
  periodText: string;
}
