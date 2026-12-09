import { createFileRoute } from '@tanstack/react-router';

import { CustomersListShow } from '@/api/model';

import { hasPermission, useSession } from '@/features/auth/session';
import { CustomersScreen } from '@/features/customers/CustomersScreen';

const SHOWS: string[] = Object.values(CustomersListShow);

export const Route = createFileRoute('/_authed/_app/customers/')({
  // Home links straight to those who owe, or are overdue.
  validateSearch: (search: Record<string, unknown>): { show?: CustomersListShow } =>
    typeof search.show === 'string' && SHOWS.includes(search.show)
      ? { show: search.show as CustomersListShow }
      : {},
  component: CustomersRoute,
});

function CustomersRoute() {
  const session = useSession();
  const { show } = Route.useSearch();
  return (
    <CustomersScreen
      show={show}
      canView={hasPermission(session, 'ledgers.view')}
      canManage={hasPermission(session, 'customers.manage')}
    />
  );
}
