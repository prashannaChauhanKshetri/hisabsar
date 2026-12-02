import { ActionIcon, Avatar, Group, Stack, Text, Tooltip } from '@mantine/core';
import { IconLogout } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { useLogout } from '@/features/auth/use-logout';
import { useSession } from '@/features/auth/session';

import classes from './Sidebar.module.css';

function initials(fullName: string): string {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/**
 * Who is signed in, with Log out (owner's choice: in the sidebar, like the reference's profile card).
 * Collapsed sidebar: just the Log out button.
 */
export function ProfileCard({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useTranslation();
  const { user } = useSession();
  const { logOut, isPending } = useLogout();

  if (collapsed) {
    return (
      <Tooltip label={t('userMenu.logOut')} position="right">
        <ActionIcon
          variant="subtle"
          className={classes.toggle}
          aria-label={t('userMenu.logOut')}
          onClick={logOut}
          loading={isPending}
        >
          <IconLogout size={22} stroke={1.75} />
        </ActionIcon>
      </Tooltip>
    );
  }

  // One row, not the reference's tall card: on a 1366×768 laptop (the primary screen) a tall card
  // pushes the last nav items out of view.
  return (
    <Group className={classes.profile} gap="sm" wrap="nowrap">
      <Avatar color="brand" variant="filled" radius="100%" size="md">
        {initials(user.fullName)}
      </Avatar>
      <Stack gap={0} miw={0} style={{ flex: 1 }}>
        <Text className={classes.profileName} size="sm" fw={600} truncate>
          {user.fullName}
        </Text>
        <Text className={classes.profileMeta} size="xs" truncate>
          {user.email}
        </Text>
      </Stack>
      <Tooltip label={t('userMenu.logOut')}>
        <ActionIcon
          className={classes.profileButton}
          radius="100%"
          aria-label={t('userMenu.logOut')}
          onClick={logOut}
          loading={isPending}
        >
          <IconLogout size={20} stroke={1.75} />
        </ActionIcon>
      </Tooltip>
    </Group>
  );
}
