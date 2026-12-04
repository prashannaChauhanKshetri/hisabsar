import { createFileRoute } from '@tanstack/react-router';

import { BillsScreen } from '@/features/bills/BillsScreen';

export const Route = createFileRoute('/_authed/_app/bills')({
  validateSearch: (search: Record<string, unknown>): { bill?: string } =>
    typeof search.bill === 'string' ? { bill: search.bill } : {},
  component: BillsRoute,
});

function BillsRoute() {
  const { bill } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <BillsScreen
      openId={bill}
      onOpen={(id) => void navigate({ search: id ? { bill: id } : {}, replace: !id })}
    />
  );
}
