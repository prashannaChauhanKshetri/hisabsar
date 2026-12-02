import { ActionIcon, Chip, ColorSwatch, Group, Stack, Text, TextInput } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getOptionsListQueryKey, useOptionsCreate, useOptionsList } from '@/api/hisabsar';
import type { OptionsListKind } from '@/api/model';
import { ErrorAlert } from '@/components/ui/ErrorAlert';

interface OptionPickerProps {
  kind: OptionsListKind;
  label: string;
  addLabel: string;
  value: string[];
  onChange: (values: string[]) => void;
}

/**
 * Choose sizes or colours as chips, in the shop's own order (S before M before L, not click order).
 * A missing one can be added on the spot, and it is selected straight away.
 */
export function OptionPicker({ kind, label, addLabel, value, onChange }: OptionPickerProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const options = useOptionsList({ kind });
  const create = useOptionsCreate();
  const [draft, setDraft] = useState('');
  const all = options.data ?? [];
  const inShopOrder = (values: string[]) =>
    all.map((o) => o.value).filter((v) => values.includes(v));

  const add = () => {
    const name = draft.trim();
    if (!name) return;
    create.mutate(
      { data: { kind, value: name } },
      {
        onSuccess: (option) => {
          setDraft('');
          void queryClient
            .invalidateQueries({ queryKey: getOptionsListQueryKey({ kind }) })
            .then(() => {
              onChange([...value, option.value]);
            });
        },
      },
    );
  };

  return (
    <Stack gap="xs">
      <Text fw={600}>{label}</Text>
      <Chip.Group
        multiple
        value={value}
        onChange={(v) => {
          onChange(inShopOrder(v));
        }}
      >
        <Group gap="xs">
          {all.map((o) => (
            <Chip key={o.id} value={o.value} variant="outline">
              <Group gap={6} wrap="nowrap">
                {o.hex && <ColorSwatch color={o.hex} size={14} aria-hidden />}
                {o.value}
              </Group>
            </Chip>
          ))}
        </Group>
      </Chip.Group>
      <Group gap="xs" wrap="nowrap" maw="20rem">
        <TextInput
          flex={1}
          placeholder={addLabel}
          aria-label={addLabel}
          value={draft}
          onChange={(e) => {
            setDraft(e.currentTarget.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault(); // do not submit the product form
              add();
            }
          }}
        />
        <ActionIcon
          variant="default"
          aria-label={`${t('products.addOption')}: ${label}`}
          onClick={add}
          loading={create.isPending}
        >
          <IconPlus size={18} stroke={1.75} />
        </ActionIcon>
      </Group>
      {create.error && <ErrorAlert>{t(`errors.${create.error.code}`)}</ErrorAlert>}
    </Stack>
  );
}
