import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect } from 'react';

import { useSyncState } from '@/lib/sync-status';

import { SyncBadge } from './SyncBadge';

/** Sets the pending/failed sync state for a story (Phase 1's outbox does this in the app). */
function WithSyncState({ pending, failed }: { pending: number; failed: boolean }) {
  useEffect(() => {
    useSyncState.setState({ pending, failed });
    return () => {
      useSyncState.setState({ pending: 0, failed: false });
    };
  }, [pending, failed]);
  return <SyncBadge onClick={() => undefined} />;
}

const meta: Meta<typeof WithSyncState> = {
  title: 'UI/SyncBadge',
  component: WithSyncState,
  args: { pending: 0, failed: false },
};
export default meta;
type Story = StoryObj<typeof WithSyncState>;

/** Offline comes from the browser's network state: DevTools → Network → Offline shows it here. */
export const Online: Story = {};
export const Syncing: Story = { args: { pending: 3 } };
export const Failed: Story = { args: { pending: 3, failed: true } };
