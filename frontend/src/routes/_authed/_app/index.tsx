import { createFileRoute } from '@tanstack/react-router';

import { ModulePlaceholder } from '@/app/shell/ModulePlaceholder';

// Home = the owner's dashboard (plan §12.7.10), built in phase 2.
export const Route = createFileRoute('/_authed/_app/')({
  component: () => <ModulePlaceholder module="home" />,
});
