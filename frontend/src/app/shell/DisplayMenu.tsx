import {
  ActionIcon,
  Popover,
  SegmentedControl,
  Stack,
  Text,
  useMantineColorScheme,
} from '@mantine/core';
import { IconAdjustmentsHorizontal } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { usePreferences } from '@/lib/preferences';

function Setting({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack gap={4}>
      <Text size="sm" fw={500}>
        {label}
      </Text>
      {children}
    </Stack>
  );
}

/**
 * Per-device display settings in one place: theme, calendar (BS/AD/both, ADR 0008), digits and
 * touch mode. Grouped so the top bar fits a 1366 px laptop; language stays a separate toggle
 * because staff switch it most.
 */
export function DisplayMenu() {
  const { t } = useTranslation();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const prefs = usePreferences();

  return (
    <Popover position="bottom-end" shadow="md" width={300} withinPortal>
      <Popover.Target>
        <ActionIcon variant="subtle" color="slate" aria-label={t('display.open')}>
          <IconAdjustmentsHorizontal size={20} stroke={1.75} />
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="md">
          <Setting label={t('display.theme')}>
            <SegmentedControl
              fullWidth
              value={colorScheme}
              onChange={(v) => {
                setColorScheme(v);
              }}
              data={[
                { value: 'light', label: t('display.light') },
                { value: 'dark', label: t('display.dark') },
                { value: 'auto', label: t('display.system') },
              ]}
            />
          </Setting>
          <Setting label={t('display.calendar')}>
            <SegmentedControl
              fullWidth
              value={prefs.calendarDisplay}
              onChange={(v) => {
                prefs.setCalendarDisplay(v);
              }}
              data={[
                { value: 'bs', label: t('display.bs') },
                { value: 'ad', label: t('display.ad') },
                { value: 'both', label: t('display.both') },
              ]}
            />
          </Setting>
          <Setting label={t('display.digits')}>
            <SegmentedControl
              fullWidth
              value={prefs.nepaliDigits ? 'ne' : 'latn'}
              onChange={(v) => {
                prefs.setNepaliDigits(v === 'ne');
              }}
              // The options show themselves: no translation needed.
              data={[
                { value: 'latn', label: '123' },
                { value: 'ne', label: '१२३' },
              ]}
            />
          </Setting>
          <Setting label={t('display.touch')}>
            <SegmentedControl
              fullWidth
              value={prefs.touchMode}
              onChange={(v) => {
                prefs.setTouchMode(v);
              }}
              data={[
                { value: 'auto', label: t('display.auto') },
                { value: 'on', label: t('display.on') },
                { value: 'off', label: t('display.off') },
              ]}
            />
          </Setting>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
