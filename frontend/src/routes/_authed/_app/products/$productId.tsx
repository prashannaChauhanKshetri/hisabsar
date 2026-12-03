import { createFileRoute } from '@tanstack/react-router';

import { hasPermission, useSession } from '@/features/auth/session';
import { ProductEditorScreen } from '@/features/products/ProductEditorScreen';

function ProductRoute() {
  const { productId } = Route.useParams();
  const session = useSession();
  return (
    <ProductEditorScreen
      productId={productId}
      canEdit={hasPermission(session, 'catalog.edit')}
      canEditPrice={hasPermission(session, 'prices.edit')}
      canSeeCost={hasPermission(session, 'cost_price.view')}
    />
  );
}

export const Route = createFileRoute('/_authed/_app/products/$productId')({
  component: ProductRoute,
});
