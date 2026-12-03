import { createFileRoute } from '@tanstack/react-router';

import { SellLayout } from '@/app/shell/SellLayout';
import { hasPermission, useSession } from '@/features/auth/session';
import { SellScreen } from '@/features/sell/SellScreen';

// The POS. Outside the `_app` layout on purpose: full-screen, no sidebar (plan §12.6).
export const Route = createFileRoute('/_authed/sell')({
  component: SellRoute,
});

/** The route composes: features (sell, auth) never import each other. */
function SellRoute() {
  const session = useSession();
  return (
    <SellLayout>
      <SellScreen canSell={hasPermission(session, 'sales.create')} />
    </SellLayout>
  );
}
