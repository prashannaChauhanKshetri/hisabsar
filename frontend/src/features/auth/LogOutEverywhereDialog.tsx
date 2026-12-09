import { Button, Flex, Modal, Stack, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useTranslation } from 'react-i18next';

import { ErrorAlert } from '@/components/ui/ErrorAlert';

import { useLogout } from './use-logout';

interface LogOutEverywhereDialogProps {
  onClose: () => void;
}

/** "Log out all devices" (plan §10.2): what it does, and what it leaves alone, before it is done. */
export function LogOutEverywhereDialog({ onClose }: LogOutEverywhereDialogProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 36em)');
  const { logOutEverywhere, everywhere } = useLogout();

  return (
    <Modal
      opened
      onClose={onClose}
      fullScreen={phone}
      title={t('settings.everywhereTitle')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <Stack gap="md">
        <Text size="sm">{t('settings.everywhereBody')}</Text>
        <Text size="sm">{t('settings.everywhereKept')}</Text>
        {everywhere.error && <ErrorAlert>{t(`errors.${everywhere.error.code}`)}</ErrorAlert>}
        {/* On a phone the two buttons do not fit side by side: full width, the way out last. */}
        <Flex direction={phone ? 'column-reverse' : 'row'} justify="flex-end" gap="sm">
          <Button variant="default" onClick={onClose} data-autofocus fullWidth={phone}>
            {t('settings.everywhereKeep')}
          </Button>
          <Button
            color="maroon.6"
            onClick={logOutEverywhere}
            loading={everywhere.isPending}
            fullWidth={phone}
          >
            {t('settings.everywhere')}
          </Button>
        </Flex>
      </Stack>
    </Modal>
  );
}
