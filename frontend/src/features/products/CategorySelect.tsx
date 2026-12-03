import { ActionIcon, Button, Group, Popover, Select, Stack, TextInput } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getCategoriesListQueryKey, useCategoriesCreate, useCategoriesList } from '@/api/hisabsar';
import { ErrorAlert } from '@/components/ui/ErrorAlert';

interface CategorySelectProps {
  value: string | null;
  onChange: (id: string | null) => void;
  disabled?: boolean;
}

/** Category picker with "+" to create one without leaving the form; the new one is selected. */
export function CategorySelect({ value, onChange, disabled = false }: CategorySelectProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const categories = useCategoriesList();
  const create = useCategoriesCreate();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');

  const add = () => {
    if (!name.trim()) return;
    create.mutate(
      { data: { name: name.trim() } },
      {
        onSuccess: (category) => {
          void queryClient.invalidateQueries({ queryKey: getCategoriesListQueryKey() });
          onChange(category.id);
          setName('');
          setOpen(false);
        },
      },
    );
  };

  return (
    <Group gap="xs" align="flex-end" wrap="nowrap">
      <Select
        flex={1}
        label={t('products.category')}
        placeholder={t('products.noCategory')}
        clearable
        searchable
        data={(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
      <Popover opened={open} onChange={setOpen} position="bottom-end" trapFocus>
        <Popover.Target>
          <ActionIcon
            variant="default"
            disabled={disabled}
            aria-label={t('products.newCategory')}
            onClick={() => {
              setOpen((o) => !o);
            }}
          >
            <IconPlus size={18} stroke={1.75} />
          </ActionIcon>
        </Popover.Target>
        <Popover.Dropdown>
          <Stack gap="xs" w="16rem">
            <TextInput
              label={t('products.newCategory')}
              value={name}
              onChange={(e) => {
                setName(e.currentTarget.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault(); // do not submit the product form
                  add();
                }
              }}
            />
            {create.error && <ErrorAlert>{t(`errors.${create.error.code}`)}</ErrorAlert>}
            <Button onClick={add} loading={create.isPending}>
              {t('products.addOption')}
            </Button>
          </Stack>
        </Popover.Dropdown>
      </Popover>
    </Group>
  );
}
