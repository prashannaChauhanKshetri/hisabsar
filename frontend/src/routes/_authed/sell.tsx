import { createFileRoute } from '@tanstack/react-router';

import { ModulePlaceholder } from '@/app/shell/ModulePlaceholder';
import { SellLayout } from '@/app/shell/SellLayout';

// The POS. Outside the `_app` layout on purpose: full-screen, no sidebar (plan §12.6).
export const Route = createFileRoute('/_authed/sell')({
  component: () => (
    <SellLayout>
      <ModulePlaceholder module="sell" />
    </SellLayout>
  ),
});
