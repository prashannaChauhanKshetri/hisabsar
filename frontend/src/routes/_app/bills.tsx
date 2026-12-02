import { createFileRoute } from '@tanstack/react-router';

import { ModulePlaceholder } from '@/app/shell/ModulePlaceholder';

export const Route = createFileRoute('/_app/bills')({
  component: () => <ModulePlaceholder module="bills" />,
});
