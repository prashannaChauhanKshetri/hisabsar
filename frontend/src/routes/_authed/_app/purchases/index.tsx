import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { PurchasesScreen } from '@/features/purchasing/PurchasesScreen';

export const Route = createFileRoute('/_authed/_app/purchases/')({
  validateSearch: (search: Record<string, unknown>): { open?: string } =>
    typeof search.open === 'string' ? { open: search.open } : {},
  component: PurchasesRoute,
});

function PurchasesRoute() {
  const { open } = Route.useSearch();
  const session = useSession();
  const navigate = Route.useNavigate();
  return (
    <PurchasesScreen
      openId={open}
      canBuy={
        hasPermission(session, 'purchases.create') && hasPermission(session, 'cost_price.view')
      }
      onOpen={(id) => void navigate({ search: id ? { open: id } : {}, replace: !id })}
    />
  );
}
