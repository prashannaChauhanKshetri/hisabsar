import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { SuppliersScreen } from '@/features/purchasing/SuppliersScreen';

export const Route = createFileRoute('/_authed/_app/suppliers/')({
  component: SuppliersRoute,
});

function SuppliersRoute() {
  const session = useSession();
  return (
    <SuppliersScreen
      canBuy={
        hasPermission(session, 'purchases.create') && hasPermission(session, 'cost_price.view')
      }
    />
  );
}
