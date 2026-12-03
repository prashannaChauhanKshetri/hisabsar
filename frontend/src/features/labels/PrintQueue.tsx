import { ActionIcon, Button, Group, NumberInput, Stack, Text } from '@mantine/core';
import { IconX } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';

import { MAX_QTY, type QueueLine, totalLabels, variantText } from './queue';

interface PrintQueueProps {
  queue: QueueLine[];
  onChange: (queue: QueueLine[]) => void;
}

/** What will be printed: one line per variant with how many labels, editable. */
export function PrintQueue({ queue, onChange }: PrintQueueProps) {
  const { t } = useTranslation();

  if (queue.length === 0) {
    return (
      <Text c={hs('text2')} py="md">
        {t('labels.queueEmpty')}
      </Text>
    );
  }

  return (
    <Stack gap="sm">
      <Stack component="ul" gap="xs" p={0} m={0} aria-label={t('labels.queue')}>
        {queue.map((line, i) => {
          const name = `${line.item.name} ${variantText(line.item)}`.trim();
          return (
            <Group
              component="li"
              key={line.item.variantId}
              gap="sm"
              wrap="nowrap"
              style={{ listStyle: 'none' }}
            >
              <Stack gap={0} flex={1} miw={0}>
                <Text size="sm" fw={600} truncate>
                  {line.item.name}
                </Text>
                <Text size="sm" c={hs('text2')} truncate>
                  {[variantText(line.item), line.item.barcode].filter(Boolean).join(' · ')}
                </Text>
              </Stack>
              <NumberInput
                hideControls
                w="6rem"
                min={1}
                max={MAX_QTY}
                allowDecimal={false}
                allowNegative={false}
                clampBehavior="strict"
                aria-label={t('labels.qtyOf', { variant: name })}
                value={line.qty}
                onChange={(value) => {
                  const qty = typeof value === 'number' ? value : 1;
                  onChange(queue.map((l, j) => (j === i ? { ...l, qty: Math.max(qty, 1) } : l)));
                }}
              />
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={t('labels.remove', { variant: name })}
                onClick={() => {
                  onChange(queue.filter((_, j) => j !== i));
                }}
              >
                <IconX size={18} stroke={1.75} />
              </ActionIcon>
            </Group>
          );
        })}
      </Stack>
      <Group justify="space-between">
        <Text fw={600}>{t('labels.total', { count: totalLabels(queue) })}</Text>
        <Button
          variant="subtle"
          color="gray"
          onClick={() => {
            onChange([]);
          }}
        >
          {t('labels.clear')}
        </Button>
      </Group>
    </Stack>
  );
}
