import { ActionIcon, Tooltip, VisuallyHidden } from '@mantine/core';
import { useNetwork } from '@mantine/hooks';
import {
  IconAlertTriangle,
  IconCloudCheck,
  IconCloudOff,
  IconCloudX,
  IconRefresh,
  type Icon,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { hs, type SemanticToken } from '@/app/tokens';
import { syncStatusOf, useSyncState, type SyncStatus } from '@/lib/sync-status';

const LOOK: Record<SyncStatus, { icon: Icon; color: SemanticToken }> = {
  online: { icon: IconCloudCheck, color: 'successText' },
  offline: { icon: IconCloudOff, color: 'warningText' },
  syncing: { icon: IconRefresh, color: 'text2' },
  failed: { icon: IconCloudX, color: 'dangerText' },
  attention: { icon: IconAlertTriangle, color: 'dangerText' },
};

/**
 * Connection and sync state as an icon only (owner's choice, to keep the top bar clean), always
 * visible (plan §12.5 rule 3). The shape changes with the state, not just the colour. The full words
 * are in a tooltip, and in hidden text that screen readers announce when it changes (role="status").
 * Pressing it shows the bills behind it.
 */
export function SyncBadge({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  const { online } = useNetwork();
  const state = useSyncState();
  const status = syncStatusOf(online, state);
  const { icon: StatusIcon, color } = LOOK[status];
  const label = t(`sync.${status}`, {
    count: status === 'attention' ? state.attention : state.pending,
  });

  return (
    <>
      <Tooltip label={label}>
        <ActionIcon
          variant="subtle"
          color="teal"
          c={hs(color)}
          aria-label={t('waiting.title')}
          onClick={onClick}
        >
          <StatusIcon size={22} stroke={1.75} />
        </ActionIcon>
      </Tooltip>
      <VisuallyHidden role="status" aria-live="polite">
        {label}
      </VisuallyHidden>
    </>
  );
}
