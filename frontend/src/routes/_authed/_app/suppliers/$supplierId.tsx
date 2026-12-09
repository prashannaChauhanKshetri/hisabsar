import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { SupplierScreen } from '@/features/purchasing/SupplierScreen';

export const Route = createFileRoute('/_authed/_app/suppliers/$supplierId')({
  component: SupplierRoute,
});

function SupplierRoute() {
  const { supplierId } = Route.useParams();
  const session = useSession();
  return (
    <SupplierScreen
      supplierId={supplierId}
      canBuy={
        hasPermission(session, 'purchases.create') && hasPermission(session, 'cost_price.view')
      }
      canPay={hasPermission(session, 'suppliers.pay')}
    />
  );
}
