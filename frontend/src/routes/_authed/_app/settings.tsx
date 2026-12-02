import { IconAdjustmentsHorizontal, IconUserCircle } from '@tabler/icons-react';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { AccountPanel } from '@/features/auth/AccountPanel';
import { DisplaySettingsPanel } from '@/features/settings/DisplaySettingsPanel';
import { SETTINGS_SECTIONS, type SettingsSectionKey } from '@/features/settings/sections';
import { SettingsLayout } from '@/features/settings/SettingsLayout';

export const Route = createFileRoute('/_authed/_app/settings')({
  validateSearch: (search: Record<string, unknown>): { section?: SettingsSectionKey } => {
    const section = SETTINGS_SECTIONS.find((s) => s === search.section);
    return section ? { section } : {};
  },
  component: SettingsRoute,
});

/** The route composes the sections: features (settings, auth) never import each other. */
function SettingsRoute() {
  const { t } = useTranslation();
  const { section = 'display' } = Route.useSearch();
  return (
    <SettingsLayout
      current={section}
      sections={[
        {
          key: 'display',
          label: t('settings.display'),
          description: t('settings.displayHelp'),
          icon: IconAdjustmentsHorizontal,
          content: <DisplaySettingsPanel />,
        },
        {
          key: 'account',
          label: t('settings.account'),
          description: t('settings.accountHelp'),
          icon: IconUserCircle,
          content: <AccountPanel />,
        },
      ]}
    />
  );
}
