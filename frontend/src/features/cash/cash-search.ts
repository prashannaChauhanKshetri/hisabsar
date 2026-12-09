import type { PeriodSearch } from '@/components/report/use-period';

export const CASH_TABS = ['today', 'book', 'expenses'] as const;
export type CashTab = (typeof CASH_TABS)[number];

/** The address keeps the tab and, for the cash book and expenses, the period. */
export interface CashSearch extends PeriodSearch {
  tab?: CashTab | undefined;
}
