import { ActionIcon, Anchor, Popover, SegmentedControl, Stack, Switch, Text } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconAdjustmentsHorizontal } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { useDisplaySettings } from '@/components/ui/display-settings';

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
 * Quick display settings in the top bar (same definitions as Settings → Display). Language has its
 * own top-bar switch, so it is not repeated here.
 */
export function DisplayMenu() {
  const { t } = useTranslation();
  const [opened, { toggle, close }] = useDisclosure(false);
  const { choices, digits } = useDisplaySettings();

  return (
    <Popover opened={opened} onChange={toggle} position="bottom-end" shadow="md" width={300}>
      <Popover.Target>
        <ActionIcon variant="subtle" color="teal" aria-label={t('display.open')} onClick={toggle}>
          <IconAdjustmentsHorizontal size={22} stroke={1.75} />
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="md">
          {choices
            .filter((c) => c.id !== 'language')
            .map((setting) => (
              <Setting key={setting.id} label={setting.label}>
                <SegmentedControl
                  fullWidth
                  aria-label={setting.label}
                  value={setting.value}
                  onChange={setting.onChange}
                  data={setting.options}
                />
              </Setting>
            ))}
          <Switch
            label={digits.label}
            checked={digits.checked}
            onChange={(e) => {
              digits.onChange(e.currentTarget.checked);
            }}
          />
          <Anchor component={Link} to="/settings" size="sm" onClick={close}>
            {t('settings.allSettings')}
          </Anchor>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
