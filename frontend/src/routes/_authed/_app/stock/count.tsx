import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { CountScreen } from '@/features/stock/CountScreen';

export const Route = createFileRoute('/_authed/_app/stock/count')({
  component: CountRoute,
});

function CountRoute() {
  const session = useSession();
  return <CountScreen canCount={hasPermission(session, 'stock.count')} />;
}
