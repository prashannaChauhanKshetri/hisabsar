import { Alert, Card, Divider, Select, Skeleton, Stack, Switch, Text } from '@mantine/core';
import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { useRegistersList } from '@/api/hisabsar';
import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { useDevice } from '@/lib/device';

/** Settings → This device: which of the shop's counters this device is (plan P4). */
export function ThisDevicePanel() {
  const { t } = useTranslation();
  const registers = useRegistersList();
  const register = useDevice((s) => s.register);
  const setRegister = useDevice((s) => s.setRegister);
  const autoPrint = useDevice((s) => s.autoPrint);
  const setAutoPrint = useDevice((s) => s.setAutoPrint);

  if (registers.isPending) return <Skeleton h="10rem" radius="lg" aria-busy />;
  if (registers.isError) return <ErrorAlert>{t(`errors.${registers.error.code}`)}</ErrorAlert>;

  const list = registers.data;
  // Chosen once, then turned off on the server: the device must pick again before selling.
  const gone = register !== null && !list.some((r) => r.id === register.id);

  return (
    <Card>
      <Stack gap="md">
        <Select
          label={t('device.register')}
          description={t('device.registerHelp')}
          placeholder={t('device.registerNone')}
          maw="24rem"
          allowDeselect={false}
          data={list.map((r) => ({
            value: r.id,
            label: `${r.code} · ${r.name} (${r.outletName})`,
          }))}
          value={gone ? null : (register?.id ?? null)}
          onChange={(id) => {
            const chosen = list.find((r) => r.id === id);
            setRegister(chosen ? { id: chosen.id, code: chosen.code } : null);
          }}
          nothingFoundMessage={t('device.noRegisters')}
        />
        {gone && (
          <Alert
            color="maroon"
            variant="light"
            icon={<IconAlertTriangle size={20} stroke={1.75} />}
            title={t('device.registerGoneTitle', { code: register.code })}
          >
            {t('device.registerGoneBody')}
          </Alert>
        )}
        <Text size="sm" c={hs('text2')}>
          {t('device.oneDeviceOneRegister')}
        </Text>
        <Divider />
        <Switch
          size="lg"
          label={t('device.autoPrint')}
          description={t('device.autoPrintHelp')}
          checked={autoPrint}
          onChange={(event) => {
            setAutoPrint(event.currentTarget.checked);
          }}
          // A check mark in the thumb: "on" never depends on colour alone.
          thumbIcon={
            autoPrint ? <IconCheck size={12} stroke={3} color="var(--hs-on-primary)" /> : null
          }
        />
      </Stack>
    </Card>
  );
}
