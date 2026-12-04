import { ActionIcon, AppShell, Group, ScrollArea, Stack, Text, Tooltip } from '@mantine/core';
import { IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { BrandLogo } from '@/components/ui/BrandLogo';
import { usePreferences } from '@/lib/preferences';

import { modules, type AppModule } from '../navigation';
import { ProfileCard } from './ProfileCard';
import { RouterNavLink } from '@/components/ui/RouterLinks';
import classes from './Sidebar.module.css';

/** Sidebar icons are a step bigger than the rest of the UI (owner's request, reference layout). */
const NAV_ICON_SIZE = 24;

export function Sidebar() {
  const { t } = useTranslation();
  const collapsed = usePreferences((s) => s.sidebarCollapsed);
  const setCollapsed = usePreferences((s) => s.setSidebarCollapsed);
  const ToggleIcon = collapsed ? IconLayoutSidebarLeftExpand : IconLayoutSidebarLeftCollapse;
  const toggleLabel = collapsed ? t('nav.expand') : t('nav.collapse');

  const renderLink = ({ key, to, icon: Icon }: AppModule) => {
    const label = t(`nav.${key}`);
    const link = (
      <RouterNavLink
        key={key}
        to={to}
        // Home is '/', which would otherwise match every route.
        activeOptions={{ exact: to === '/' }}
        label={collapsed ? undefined : label}
        aria-label={collapsed ? label : undefined}
        leftSection={<Icon size={NAV_ICON_SIZE} stroke={1.75} aria-hidden />}
        classNames={{
          root: collapsed ? `${classes.link} ${classes.collapsed}` : classes.link,
          section: classes.section,
        }}
      />
    );
    return collapsed ? (
      <Tooltip key={key} label={label} position="right">
        {link}
      </Tooltip>
    ) : (
      link
    );
  };

  return (
    <AppShell.Navbar className={classes.root} p="sm" aria-label={t('nav.label')}>
      <Group h={44} px="xs" justify={collapsed ? 'center' : 'space-between'} wrap="nowrap">
        {!collapsed && (
          // The wrapper centres the logo on the button: by itself it aligns to the top.
          <div>
            <BrandLogo height={30} surface="onDark" />
          </div>
        )}
        <ActionIcon
          variant="subtle"
          className={classes.toggle}
          aria-label={toggleLabel}
          onClick={() => {
            setCollapsed(!collapsed);
          }}
        >
          <ToggleIcon size={22} stroke={1.75} />
        </ActionIcon>
      </Group>

      <AppShell.Section grow component={ScrollArea} mt="sm">
        <Stack gap={2}>
          {modules.filter((m) => m.group === 'main').map(renderLink)}
          {!collapsed && (
            <Text className={classes.groupLabel} size="xs" fw={500} px="sm">
              {t('nav.others')}
            </Text>
          )}
          {modules.filter((m) => m.group === 'others').map(renderLink)}
        </Stack>
      </AppShell.Section>

      <AppShell.Section pt="sm">
        <ProfileCard collapsed={collapsed} />
      </AppShell.Section>
    </AppShell.Navbar>
  );
}
