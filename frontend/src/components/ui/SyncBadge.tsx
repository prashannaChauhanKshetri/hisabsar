import { Badge } from '@mantine/core';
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
 * Always-visible connection and sync state (plan §12.5 rule 3). Offline is shown calmly, not as an
 * error: billing keeps working offline. Changes are announced to screen readers (role="status").
 */
export function SyncBadge() {
  const { t } = useTranslation();
  const { online } = useNetwork();
  const { pending, failed } = useSyncState();
  const status = syncStatusOf(online, pending, failed);
  const { icon: StatusIcon, color } = LOOK[status];

  return (
    <div role="status" aria-live="polite">
      <Badge
        variant="outline"
        radius="xl"
        size="lg"
        tt="none"
        fw={500}
        c={hs(color)}
        className={classes.badge}
        leftSection={<StatusIcon size={16} stroke={1.75} aria-hidden />}
      >
        <span className={classes.label}>{t(`sync.${status}`, { count: pending })}</span>
      </Badge>
    </div>
  );
}
