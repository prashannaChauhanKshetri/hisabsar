import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { NewProductScreen } from '@/features/products/NewProductScreen';

function NewProductRoute() {
  return <NewProductScreen canSeeCost={hasPermission(useSession(), 'cost_price.view')} />;
}

export const Route = createFileRoute('/_authed/_app/products/new')({
  component: NewProductRoute,
});
