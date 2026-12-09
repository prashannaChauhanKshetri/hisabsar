import { createFileRoute } from '@tanstack/react-router';

import { type Preset, PRESETS } from '@/components/report/periods';
import { hasPermission, useSession } from '@/features/auth/session';
import { CASH_TABS, type CashSearch, type CashTab } from '@/features/cash/cash-search';
import { CashScreen } from '@/features/cash/CashScreen';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;

export const Route = createFileRoute('/_authed/_app/cash')({
  validateSearch: (search: Record<string, unknown>): CashSearch => {
    const day = (value: unknown) =>
      typeof value === 'string' && DAY.test(value) ? value : undefined;
    const tab = pick<CashTab>(search.tab, CASH_TABS);
    const found: CashSearch = {
      tab: tab === 'today' ? undefined : tab,
      period: pick<Preset>(search.period, PRESETS),
      from: day(search.from),
      to: day(search.to),
    };
    // Only what is set, so the address stays short.
    return Object.fromEntries(Object.entries(found).filter(([, value]) => value !== undefined));
  },
  component: CashRoute,
});

function CashRoute() {
  const session = useSession();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <CashScreen
      canUse={hasPermission(session, 'sales.create')}
      canClose={hasPermission(session, 'cash.close_session')}
      canReceive={hasPermission(session, 'payments.receive')}
      canAddCustomers={hasPermission(session, 'customers.manage')}
      shopName={session.tenant.name}
      search={search}
      onSearch={(next) => {
        void navigate({ search: next, replace: true });
      }}
    />
  );
}
