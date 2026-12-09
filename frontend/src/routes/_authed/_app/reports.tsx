import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { type By, type Preset, PRESETS } from '@/components/report/periods';
import {
  type Group,
  GROUPS,
  REPORTS,
  type ReportKey,
  type ReportSearch,
  SLOW_DAYS,
  type SlowDays,
} from '@/features/reports/reports';
import { ReportsScreen } from '@/features/reports/ReportsScreen';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;

export const Route = createFileRoute('/_authed/_app/reports')({
  validateSearch: (search: Record<string, unknown>): ReportSearch => {
    const day = (value: unknown) =>
      typeof value === 'string' && DAY.test(value) ? value : undefined;
    const found: ReportSearch = {
      report: pick<ReportKey>(search.report, REPORTS),
      period: pick<Preset>(search.period, PRESETS),
      from: day(search.from),
      to: day(search.to),
      by: pick<By>(search.by, ['day', 'month']),
      group: pick<Group>(search.group, GROUPS),
      days: SLOW_DAYS.find((d) => String(d) === String(search.days)) satisfies SlowDays | undefined,
    };
    // Only what is set, so the address stays short.
    return Object.fromEntries(Object.entries(found).filter(([, value]) => value !== undefined));
  },
  component: ReportsRoute,
});

function ReportsRoute() {
  const session = useSession();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <ReportsScreen
      canView={hasPermission(session, 'reports.view')}
      canSeeCost={hasPermission(session, 'cost_price.view')}
      shopName={session.tenant.name}
      search={search}
      onSearch={(next) => {
        void navigate({ search: next, replace: true });
      }}
    />
  );
}
