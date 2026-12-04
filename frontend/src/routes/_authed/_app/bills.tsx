import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { BillsScreen } from '@/features/bills/BillsScreen';

export const Route = createFileRoute('/_authed/_app/bills')({
  validateSearch: (search: Record<string, unknown>): { bill?: string } =>
    typeof search.bill === 'string' ? { bill: search.bill } : {},
  component: BillsRoute,
});

function BillsRoute() {
  const { bill } = Route.useSearch();
  const session = useSession();
  const navigate = Route.useNavigate();
  return (
    <BillsScreen
      openId={bill}
      canCancel={hasPermission(session, 'sales.cancel')}
      canReturn={hasPermission(session, 'returns.create')}
      onOpen={(id) => void navigate({ search: id ? { bill: id } : {}, replace: !id })}
    />
  );
}
