import { ActionIcon, AppShell, Group, ScrollArea, Stack, Text, Tooltip } from '@mantine/core';
import { IconLayoutSidebarLeftCollapse, IconLayoutSidebarLeftExpand } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { usePreferences } from '@/lib/preferences';

import { modules } from '../navigation';
import { RouterNavLink } from './RouterLinks';
import classes from './Sidebar.module.css';

export function Sidebar() {
  const { t } = useTranslation();
  const collapsed = usePreferences((s) => s.sidebarCollapsed);
  const setCollapsed = usePreferences((s) => s.setSidebarCollapsed);
  const ToggleIcon = collapsed ? IconLayoutSidebarLeftExpand : IconLayoutSidebarLeftCollapse;
  const toggleLabel = collapsed ? t('nav.expand') : t('nav.collapse');

  return (
    <AppShell.Navbar className={classes.root} p="sm" aria-label={t('nav.label')}>
      <Group h={40} px="xs" justify={collapsed ? 'center' : 'flex-start'}>
        <Text className={classes.brand} size={collapsed ? 'md' : 'lg'}>
          {collapsed ? t('app.name').slice(0, 1) : t('app.name')}
        </Text>
      </Group>

      <AppShell.Section grow component={ScrollArea} mt="sm">
        <Stack gap={2}>
          {modules.map(({ key, to, icon: Icon }) => {
            const label = t(`nav.${key}`);
            const link = (
              <RouterNavLink
                key={key}
                to={to}
                // Home is '/', which would otherwise match every route.
                activeOptions={{ exact: to === '/' }}
                label={collapsed ? undefined : label}
                aria-label={collapsed ? label : undefined}
                leftSection={<Icon size={20} stroke={1.75} aria-hidden />}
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
          })}
        </Stack>
      </AppShell.Section>

      <Group justify={collapsed ? 'center' : 'flex-end'} pt="sm">
        <ActionIcon
          variant="subtle"
          className={classes.toggle}
          aria-label={toggleLabel}
          onClick={() => {
            setCollapsed(!collapsed);
          }}
        >
          <ToggleIcon size={20} stroke={1.75} />
        </ActionIcon>
      </Group>
    </AppShell.Navbar>
  );
}
