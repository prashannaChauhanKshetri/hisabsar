import { createFileRoute } from '@tanstack/react-router';

import { ModulePlaceholder } from '@/app/shell/ModulePlaceholder';

export const Route = createFileRoute('/_authed/_app/suppliers')({
  component: () => <ModulePlaceholder module="suppliers" />,
});
