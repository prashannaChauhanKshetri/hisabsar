import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { CustomerScreen } from '@/features/customers/CustomerScreen';
import { useDevice } from '@/lib/device';

export const Route = createFileRoute('/_authed/_app/customers/$customerId')({
  component: CustomerRoute,
});

function CustomerRoute() {
  const { customerId } = Route.useParams();
  const session = useSession();
  const register = useDevice((s) => s.register);
  return (
    <CustomerScreen
      customerId={customerId}
      canView={hasPermission(session, 'ledgers.view')}
      canManage={hasPermission(session, 'customers.manage')}
      canReceive={hasPermission(session, 'payments.receive')}
      shopName={session.tenant.name}
      register={register}
    />
  );
}
