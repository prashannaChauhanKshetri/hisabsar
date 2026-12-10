import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { OnlineCatalogScreen } from '@/features/online-catalog/OnlineCatalogScreen';

function CatalogRoute() {
  return <OnlineCatalogScreen canEdit={hasPermission(useSession(), 'catalog.edit')} />;
}

export const Route = createFileRoute('/_authed/_app/catalog')({
  component: CatalogRoute,
});
