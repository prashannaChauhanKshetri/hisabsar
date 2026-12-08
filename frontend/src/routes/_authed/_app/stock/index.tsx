import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { StockScreen } from '@/features/stock/StockScreen';

export const Route = createFileRoute('/_authed/_app/stock/')({
  component: StockRoute,
});

function StockRoute() {
  const session = useSession();
  return (
    <StockScreen
      canView={hasPermission(session, 'catalog.view')}
      canAdjust={hasPermission(session, 'stock.adjust')}
      canCount={hasPermission(session, 'stock.count')}
    />
  );
}
