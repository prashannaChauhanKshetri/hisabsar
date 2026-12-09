import {
  IconAdjustmentsHorizontal,
  IconBuildingStore,
  IconDeviceDesktop,
  IconPrinter,
  IconUserCircle,
} from '@tabler/icons-react';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { AccountPanel } from '@/features/auth/AccountPanel';
import { hasPermission, useSession } from '@/features/auth/session';
import { HardwarePanel } from '@/features/hardware/HardwarePanel';
import { DisplaySettingsPanel } from '@/features/settings/DisplaySettingsPanel';
import { SETTINGS_SECTIONS, type SettingsSectionKey } from '@/features/settings/sections';
import { type SettingsSection, SettingsLayout } from '@/features/settings/SettingsLayout';
import { ThisDevicePanel } from '@/features/settings/ThisDevicePanel';
import { ShopSettingsPanel } from '@/features/shop/ShopSettingsPanel';
import { useDevice } from '@/lib/device';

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
  const session = useSession();
  const registerCode = useDevice((s) => s.register?.code ?? null);
  // Sections the user may not use are left out of the menu; the server refuses them anyway.
  const sections: (SettingsSection | false)[] = [
    {
      key: 'display',
      label: t('settings.display'),
      description: t('settings.displayHelp'),
      icon: IconAdjustmentsHorizontal,
      content: <DisplaySettingsPanel />,
    },
    hasPermission(session, 'settings.edit') && {
      key: 'shop',
      label: t('settings.shopSection'),
      description: t('settings.shopSectionHelp'),
      icon: IconBuildingStore,
      content: <ShopSettingsPanel registerCode={registerCode} />,
    },
    hasPermission(session, 'sales.create') && {
      key: 'device',
      label: t('settings.device'),
      description: t('settings.deviceHelp'),
      icon: IconDeviceDesktop,
      content: <ThisDevicePanel />,
    },
    hasPermission(session, 'sales.create') && {
      key: 'hardware',
      label: t('settings.hardware'),
      description: t('settings.hardwareHelp'),
      icon: IconPrinter,
      content: <HardwarePanel />,
    },
    {
      key: 'account',
      label: t('settings.account'),
      description: t('settings.accountHelp'),
      icon: IconUserCircle,
      content: <AccountPanel />,
    },
  ];
  return <SettingsLayout current={section} sections={sections.filter((s) => s !== false)} />;
}
