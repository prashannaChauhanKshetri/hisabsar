import { Button, Group, Stack, Text } from '@mantine/core';
import { IconDevicesX, IconLogout } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';

import { LogOutEverywhereDialog } from './LogOutEverywhereDialog';
import { useSession } from './session';
import { useLogout } from './use-logout';

/** Settings → Account: who is signed in on this device, Log out, and Log out all devices. */
export function AccountPanel() {
  const { t } = useTranslation();
  const { user, tenant } = useSession();
  const { logOut, isPending } = useLogout();
  const [everywhere, setEverywhere] = useState(false);

  const fields: [string, string][] = [
    [t('settings.name'), user.fullName],
    [t('settings.email'), user.email],
    [t('settings.shop'), tenant.name],
  ];

  return (
    <Stack gap="lg">
      <Stack gap="sm">
        {fields.map(([label, value]) => (
          <Group key={label} gap="md" wrap="nowrap">
            <Text c={hs('text2')} w="6rem">
              {label}
            </Text>
            <Text fw={500}>{value}</Text>
          </Group>
        ))}
      </Stack>
      <Text size="sm" c={hs('text3')}>
        {t('settings.securityNote')}
      </Text>
      <Group>
        <Button
          variant="default"
          leftSection={<IconLogout size={18} stroke={1.75} />}
          onClick={logOut}
          loading={isPending}
        >
          {t('userMenu.logOut')}
        </Button>
        <Button
          variant="default"
          leftSection={<IconDevicesX size={18} stroke={1.75} />}
          onClick={() => {
            setEverywhere(true);
          }}
        >
          {t('settings.everywhere')}
        </Button>
      </Group>
      <Text size="sm" c={hs('text3')} maw="36rem">
        {t('settings.everywhereHelp')}
      </Text>
      {everywhere && (
        <LogOutEverywhereDialog
          onClose={() => {
            setEverywhere(false);
          }}
        />
      )}
    </Stack>
  );
}
