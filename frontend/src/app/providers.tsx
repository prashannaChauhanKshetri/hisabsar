import { localStorageColorSchemeManager, MantineProvider } from '@mantine/core';
import type { ReactNode } from 'react';

import { cssVariablesResolver, theme } from './theme';

/** Storage key shared with public/color-scheme.js (the pre-React flash guard). */
export const COLOR_SCHEME_STORAGE_KEY = 'hs-color-scheme';

// Light / Dark / System, stored per device (plan §12.2). "System" is Mantine's 'auto'.
const colorSchemeManager = localStorageColorSchemeManager({ key: COLOR_SCHEME_STORAGE_KEY });

interface ProvidersProps {
  children: ReactNode;
  /** 'test' disables transitions and portals so component tests are deterministic. */
  env?: 'default' | 'test';
}

export function Providers({ children, env = 'default' }: ProvidersProps) {
  return (
    <MantineProvider
      theme={theme}
      cssVariablesResolver={cssVariablesResolver}
      colorSchemeManager={colorSchemeManager}
      defaultColorScheme="auto"
      env={env}
    >
      {children}
    </MantineProvider>
  );
}
