import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { CustomersScreen } from '@/features/customers/CustomersScreen';

export const Route = createFileRoute('/_authed/_app/customers/')({
  component: CustomersRoute,
});

function CustomersRoute() {
  const session = useSession();
  return (
    <CustomersScreen
      canView={hasPermission(session, 'ledgers.view')}
      canManage={hasPermission(session, 'customers.manage')}
    />
  );
}
