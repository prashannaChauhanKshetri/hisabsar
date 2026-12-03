import { createFileRoute } from '@tanstack/react-router';

import { useSession } from '@/features/auth/session';
import { LabelsScreen } from '@/features/labels/LabelsScreen';

function LabelsRoute() {
  const session = useSession();
  return <LabelsScreen shopName={session.tenant.name} />;
}

export const Route = createFileRoute('/_authed/_app/labels')({
  component: LabelsRoute,
});
