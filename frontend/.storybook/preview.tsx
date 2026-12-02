import '@mantine/core/styles.layer.css';
import '../src/app/fonts';
import '../src/app/i18n';
import '../src/app/global.css';

import { useMantineColorScheme } from '@mantine/core';
import type { Decorator, Preview } from '@storybook/react-vite';
import { useEffect, type ReactNode } from 'react';

import { Providers } from '../src/app/providers';
import { usePreferences } from '../src/lib/preferences';

interface Globals {
  theme?: 'light' | 'dark';
  touch?: 'on' | 'off';
  language?: 'en' | 'ne';
}

/** Applies the toolbar's choices to the same per-device settings the app uses. */
function DeviceSettings({ globals, children }: { globals: Globals; children: ReactNode }) {
  const { setColorScheme } = useMantineColorScheme();
  useEffect(() => {
    setColorScheme(globals.theme ?? 'light');
    usePreferences.setState({
      touchMode: globals.touch ?? 'off',
      language: globals.language ?? 'en',
    });
  }, [globals.theme, globals.touch, globals.language, setColorScheme]);
  return children;
}

const withAppProviders: Decorator = (Story, { globals }) => {
  return (
    <Providers>
      <DeviceSettings globals={globals as Globals}>
        <div style={{ padding: '1.5rem', background: 'var(--hs-bg)', minHeight: '100vh' }}>
          <Story />
        </div>
      </DeviceSettings>
    </Providers>
  );
};

const preview: Preview = {
  decorators: [withAppProviders],
  globalTypes: {
    theme: {
      description: 'Colour scheme',
      toolbar: { title: 'Theme', items: ['light', 'dark'], dynamicTitle: true },
    },
    touch: {
      description: 'Touch mode (48 px targets)',
      toolbar: { title: 'Touch', items: ['off', 'on'], dynamicTitle: true },
    },
    language: {
      description: 'UI language',
      toolbar: { title: 'Language', items: ['en', 'ne'], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: 'light', touch: 'off', language: 'en' },
  parameters: { a11y: { test: 'error' } },
};

export default preview;
