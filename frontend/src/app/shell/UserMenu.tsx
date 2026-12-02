import { ActionIcon, Avatar, Menu, Text } from '@mantine/core';
import { IconLogout } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { useAuthLogout } from '@/api/hisabsar';
import { hs } from '@/app/tokens';
import { useSession } from '@/features/auth/session';

function initials(fullName: string): string {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function UserMenu() {
  const { t } = useTranslation();
  const { user } = useSession();
  const queryClient = useQueryClient();
  const router = useRouter();
  const logout = useAuthLogout();

  const logOut = () => {
    logout.mutate(undefined, {
      onSettled: () => {
        // Forget everything cached for this user, so the next person at the counter sees nothing.
        queryClient.clear();
        void router.navigate({ to: '/login', replace: true });
      },
    });
  };

  return (
    <Menu position="bottom-end" shadow="md" width={240}>
      <Menu.Target>
        {/* ActionIcon, not a bare button: the theme gives it 48 px in touch mode. */}
        <ActionIcon
          variant="subtle"
          color="slate"
          radius="xl"
          aria-label={t('userMenu.open', { name: user.fullName })}
        >
          <Avatar color="slate" radius="xl" size="sm">
            {initials(user.fullName)}
          </Avatar>
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>
          <Text size="sm" fw={600} c={hs('text')}>
            {user.fullName}
          </Text>
          <Text size="xs">{user.email}</Text>
        </Menu.Label>
        <Menu.Divider />
        <Menu.Item leftSection={<IconLogout size={18} stroke={1.75} />} onClick={logOut}>
          {t('userMenu.logOut')}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
