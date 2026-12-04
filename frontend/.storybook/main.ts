import type { StorybookConfig } from '@storybook/react-vite';

// Component workbench (plan §12.12): every components/ui component, in light, dark and touch mode.
const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../src/components/**/*.stories.tsx'],
  addons: ['@storybook/addon-a11y'],
  // No usage data sent from developer machines or CI.
  core: { disableTelemetry: true },
  // Storybook reuses vite.config.ts; the router and offline plugins only matter for the app.
  viteFinal: (viteConfig) => ({
    ...viteConfig,
    plugins: (viteConfig.plugins ?? [])
      .flat()
      .filter(
        (plugin) =>
          !(
            plugin &&
            typeof plugin === 'object' &&
            'name' in plugin &&
            /tanstack|pwa/i.test(plugin.name)
          ),
      ),
  }),
};

export default config;
