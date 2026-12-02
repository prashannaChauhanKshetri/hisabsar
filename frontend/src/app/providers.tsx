import {
  localStorageColorSchemeManager,
  MantineProvider,
  mergeThemeOverrides,
} from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { createQueryClient } from './query-client';
import { cssVariablesResolver, theme } from './theme';
import { touchThemeOverride, useTouchMode } from './touch-mode';

/** Storage key shared with public/color-scheme.js (the pre-React flash guard). */
export const COLOR_SCHEME_STORAGE_KEY = 'hs-color-scheme';

// Light / Dark / System, stored per device (plan §12.2). "System" is Mantine's 'auto'.
const colorSchemeManager = localStorageColorSchemeManager({ key: COLOR_SCHEME_STORAGE_KEY });

const touchTheme = mergeThemeOverrides(theme, touchThemeOverride);

interface ProvidersProps {
  children: ReactNode;
  /** 'test' disables transitions and portals so component tests are deterministic. */
  env?: 'default' | 'test';
  /** The app passes the client the router also uses; tests get a fresh one each render. */
  queryClient?: QueryClient;
}

export function Providers({ children, env = 'default', queryClient }: ProvidersProps) {
  const touch = useTouchMode();
  const [ownClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient ?? ownClient}>
      <MantineProvider
        theme={touch ? touchTheme : theme}
        cssVariablesResolver={cssVariablesResolver}
        colorSchemeManager={colorSchemeManager}
        defaultColorScheme="auto"
        env={env}
      >
        {/* Toasts after saves (plan §12.5 rule 3), bottom-right, out of the cart's way. */}
        <Notifications position="bottom-right" autoClose={3000} />
        {children}
      </MantineProvider>
    </QueryClientProvider>
  );
}
