import { Alert } from '@mantine/core';
import { IconAlertCircle } from '@tabler/icons-react';
import type { ReactNode } from 'react';

import { hs } from '@/app/tokens';

/**
 * Inline error message in the app's danger colours (ADR 0006: `--hs-danger-text` passes AA on every
 * surface; Mantine's stock red was not measured against our palette). Announced at once (role=alert).
 */
export function ErrorAlert({ children }: { children: ReactNode }) {
  return (
    <Alert
      role="alert"
      variant="outline"
      icon={<IconAlertCircle stroke={1.75} aria-hidden />}
      styles={{
        root: { borderColor: hs('danger'), background: hs('surface2') },
        message: { color: hs('dangerText') },
        icon: { color: hs('dangerText') },
      }}
    >
      {children}
    </Alert>
  );
}
