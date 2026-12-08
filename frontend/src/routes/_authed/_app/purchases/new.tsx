import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { NewPurchaseScreen } from '@/features/purchasing/NewPurchaseScreen';

export const Route = createFileRoute('/_authed/_app/purchases/new')({
  validateSearch: (search: Record<string, unknown>): { supplier?: string } =>
    typeof search.supplier === 'string' ? { supplier: search.supplier } : {},
  component: NewPurchaseRoute,
});

function NewPurchaseRoute() {
  const { supplier } = Route.useSearch();
  const session = useSession();
  const navigate = Route.useNavigate();
  return (
    <NewPurchaseScreen
      canBuy={
        hasPermission(session, 'purchases.create') && hasPermission(session, 'cost_price.view')
      }
      canSeeShop={hasPermission(session, 'settings.edit')}
      startSupplierId={supplier}
      onSaved={(id) => void navigate({ to: '/purchases', search: { open: id } })}
    />
  );
}
