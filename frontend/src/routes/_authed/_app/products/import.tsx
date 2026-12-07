import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { ImportScreen } from '@/features/products/ImportScreen';

function ImportRoute() {
  return <ImportScreen canImport={hasPermission(useSession(), 'catalog.edit')} />;
}

export const Route = createFileRoute('/_authed/_app/products/import')({
  component: ImportRoute,
});
