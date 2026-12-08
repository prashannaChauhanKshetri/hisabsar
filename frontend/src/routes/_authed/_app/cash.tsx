import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { CashScreen } from '@/features/cash/CashScreen';

export const Route = createFileRoute('/_authed/_app/cash')({
  component: CashRoute,
});

function CashRoute() {
  const session = useSession();
  return (
    <CashScreen
      canUse={hasPermission(session, 'sales.create')}
      canClose={hasPermission(session, 'cash.close_session')}
      canReceive={hasPermission(session, 'payments.receive')}
      canAddCustomers={hasPermission(session, 'customers.manage')}
    />
  );
}
