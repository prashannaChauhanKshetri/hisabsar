import { Button, Group, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { registerSW } from 'virtual:pwa-register';

import { i18n } from './i18n';

const CHECK_EVERY_MS = 60 * 60 * 1000;

/**
 * Keeps the app's files on the device, so it opens with no internet. A new version waits until
 * someone presses Update: reloading by itself could interrupt a sale.
 */
export function keepAppOnDevice(): void {
  const update = registerSW({
    onNeedRefresh() {
      notifications.show({
        autoClose: false,
        withCloseButton: false,
        message: (
          <Group justify="space-between" wrap="nowrap">
            <Text size="sm">{i18n.t('update.ready')}</Text>
            <Button variant="default" onClick={() => void update(true)}>
              {i18n.t('update.now')}
            </Button>
          </Group>
        ),
      });
    },
    // A counter stays open for days, and the browser only looks for updates when a page loads.
    onRegisteredSW(_url, registration) {
      setInterval(() => {
        if (navigator.onLine) void registration?.update();
      }, CHECK_EVERY_MS);
    },
  });
}
