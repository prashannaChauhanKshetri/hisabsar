import { Group, SegmentedControl, Stack, Switch, Text } from '@mantine/core';
import { IconCheck } from '@tabler/icons-react';
import { useId, type ReactNode } from 'react';

import { hs } from '@/app/tokens';
import { useDisplaySettings } from '@/components/ui/display-settings';

import classes from './settings.module.css';

interface RowProps {
  label: string;
  description: string;
  control: ReactNode;
  /** When set, the label is a real <label> for that input: tapping the text toggles it. */
  htmlFor?: string;
}

function Row({ label, description, control, htmlFor }: RowProps) {
  return (
    <Group className={classes.row} justify="space-between" align="center" gap="md">
      <Stack gap={2} maw="28rem">
        {htmlFor ? (
          <Text component="label" htmlFor={htmlFor} fw={600} className={classes.clickable}>
            {label}
          </Text>
        ) : (
          <Text fw={600}>{label}</Text>
        )}
        <Text size="sm" c={hs('text2')}>
          {description}
        </Text>
      </Stack>
      {control}
    </Group>
  );
}

/** Language, theme, calendar (BS/AD/both), digits and touch mode, for this device only. */
export function DisplaySettingsPanel() {
  const { choices, digits } = useDisplaySettings();
  const digitsId = useId();
  return (
    <div>
      {choices.map((setting) => (
        <Row
          key={setting.id}
          label={setting.label}
          description={setting.description}
          control={
            <SegmentedControl
              aria-label={setting.label}
              value={setting.value}
              onChange={setting.onChange}
              data={setting.options}
            />
          }
        />
      ))}
      <Row
        label={digits.label}
        description={digits.description}
        htmlFor={digitsId}
        control={
          <Switch
            id={digitsId}
            size="lg"
            checked={digits.checked}
            onChange={(e) => {
              digits.onChange(e.currentTarget.checked);
            }}
            // A check mark in the thumb: "on" never depends on colour alone.
            thumbIcon={
              digits.checked ? (
                <IconCheck size={12} stroke={3} color="var(--hs-on-primary)" />
              ) : null
            }
          />
        }
      />
    </div>
  );
}
