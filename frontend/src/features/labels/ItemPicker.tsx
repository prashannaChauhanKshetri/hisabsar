import {
  ActionIcon,
  Button,
  Card,
  Group,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { IconCheck, IconCloudOff, IconPlus, IconSearch } from '@tabler/icons-react';
import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { type Ref, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getProductsListQueryOptions, useProductsList } from '@/api/hisabsar';
import type { Product } from '@/api/model';
import { hs } from '@/app/tokens';
import { EmptyState } from '@/components/ui/EmptyState';
import { MoneyText } from '@/components/ui/MoneyText';

import type { LabelItem } from '@/components/ui/labels/Label';
import { toItem, variantText } from './queue';

export interface PickedItem {
  item: LabelItem;
  onHand: number;
}

interface ItemPickerProps {
  /** Variant ids already on the list. */
  queued: ReadonlySet<string>;
  onAdd: (picked: PickedItem[]) => void;
  searchRef?: Ref<HTMLInputElement>;
}

const PAGE_SIZE = 20;

function onSale(product: Product): PickedItem[] {
  return product.variants
    .filter((v) => v.isActive)
    .map((v) => ({ item: toItem(product, v), onHand: v.onHand }));
}

/** Products to choose from: newest first, or found by name, design code or a scanned barcode. */
export function ItemPicker({ queued, onAdd, searchRef }: ItemPickerProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search.trim(), 250);
  const list = useProductsList(
    { limit: PAGE_SIZE, ...(debounced ? { search: debounced } : {}) },
    { query: { placeholderData: keepPreviousData } },
  );
  const products = list.data?.results ?? [];

  // A scanner types the barcode and presses Enter: add that variant at once, ready for the next.
  async function addScanned() {
    const code = search.trim();
    if (!code) return;
    const found = await queryClient.query(
      getProductsListQueryOptions({ search: code, limit: PAGE_SIZE }),
    );
    for (const product of found.results) {
      const match = onSale(product).find((p) => p.item.barcode === code);
      if (match) {
        onAdd([match]);
        setSearch('');
        return;
      }
    }
  }

  return (
    <Card>
      <Title order={3} size="h4" mb="sm">
        {t('labels.choose')}
      </Title>
      <TextInput
        ref={searchRef}
        leftSection={<IconSearch size={18} stroke={1.75} />}
        placeholder={t('labels.search')}
        aria-label={t('labels.search')}
        value={search}
        onChange={(e) => {
          setSearch(e.currentTarget.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void addScanned();
        }}
      />
      <Text size="sm" c={hs('text2')} mt="xs" mb="md">
        {t('labels.recent')}
      </Text>

      {list.isPending ? (
        <Stack gap="sm" aria-busy>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} h="4.5rem" radius="md" />
          ))}
        </Stack>
      ) : list.isError ? (
        <EmptyState
          icon={IconCloudOff}
          title={t('routeError.title')}
          description={t('routeError.body')}
          action={
            <Button variant="default" onClick={() => void list.refetch()}>
              {t('routeError.retry')}
            </Button>
          }
        />
      ) : products.length === 0 ? (
        <Text c={hs('text2')} ta="center" py="lg">
          {t('labels.noMatch')}
        </Text>
      ) : (
        <Stack component="ul" gap="md" p={0} m={0} aria-label={t('labels.choose')}>
          {products.map((product) => {
            const picked = onSale(product);
            const allQueued = picked.every((p) => queued.has(p.item.variantId));
            return (
              <Stack component="li" key={product.id} gap={4} style={{ listStyle: 'none' }}>
                <Group justify="space-between" wrap="nowrap" gap="sm">
                  <Text fw={600} truncate>
                    {product.name}{' '}
                    <Text span size="sm" c={hs('text2')} fw={400}>
                      {product.code}
                    </Text>
                  </Text>
                  {picked.length > 1 && (
                    <Button
                      variant="default"
                      size="xs"
                      disabled={allQueued}
                      aria-label={t('labels.addAll', { name: product.name })}
                      onClick={() => {
                        onAdd(picked);
                      }}
                    >
                      {t('labels.addAllShort')}
                    </Button>
                  )}
                </Group>
                {picked.map(({ item, onHand }) => {
                  const name = `${item.name} ${variantText(item)}`.trim();
                  const isQueued = queued.has(item.variantId);
                  return (
                    <Group key={item.variantId} gap="sm" wrap="nowrap" pl="sm">
                      <Text size="sm" flex={1} truncate>
                        {variantText(item) || t('products.single')}
                      </Text>
                      <MoneyText value={item.priceNpr} size="sm" />
                      <Text size="sm" c={hs('text2')} w="6rem" ta="end">
                        {t('labels.inStock', { count: onHand })}
                      </Text>
                      <ActionIcon
                        variant="default"
                        disabled={isQueued}
                        aria-label={t('labels.addVariant', { variant: name })}
                        onClick={() => {
                          onAdd([{ item, onHand }]);
                        }}
                      >
                        {isQueued ? (
                          <IconCheck size={18} stroke={1.75} />
                        ) : (
                          <IconPlus size={18} stroke={1.75} />
                        )}
                      </ActionIcon>
                    </Group>
                  );
                })}
              </Stack>
            );
          })}
        </Stack>
      )}
    </Card>
  );
}
