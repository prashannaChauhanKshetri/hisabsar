import { Tooltip, VisuallyHidden } from '@mantine/core';
import { useNetwork } from '@mantine/hooks';
import {
  IconAlertTriangle,
  IconCloudCheck,
  IconCloudOff,
  IconRefresh,
  type Icon,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { hs, type SemanticToken } from '@/app/tokens';
import { syncStatusOf, useSyncState, type SyncStatus } from '@/lib/sync-status';

import classes from './SyncBadge.module.css';

const LOOK: Record<SyncStatus, { icon: Icon; color: SemanticToken }> = {
  online: { icon: IconCloudCheck, color: 'successText' },
  offline: { icon: IconCloudOff, color: 'warningText' },
  syncing: { icon: IconRefresh, color: 'text2' },
  failed: { icon: IconAlertTriangle, color: 'dangerText' },
};

/**
 * Connection and sync state as an icon only (owner's choice, to keep the top bar clean), always
 * visible (plan §12.5 rule 3). The shape changes with the state, not just the colour. The full words
 * are in a tooltip, and in hidden text that screen readers announce when it changes (role="status").
 */
export function SyncBadge() {
  const { t } = useTranslation();
  const { online } = useNetwork();
  const { pending, failed } = useSyncState();
  const status = syncStatusOf(online, pending, failed);
  const { icon: StatusIcon, color } = LOOK[status];
  const label = t(`sync.${status}`, { count: pending });

  return (
    <Tooltip label={label}>
      <span className={classes.icon} role="status" aria-live="polite" style={{ color: hs(color) }}>
        <StatusIcon size={22} stroke={1.75} aria-hidden />
        <VisuallyHidden>{label}</VisuallyHidden>
      </span>
    </Tooltip>
  );
}
