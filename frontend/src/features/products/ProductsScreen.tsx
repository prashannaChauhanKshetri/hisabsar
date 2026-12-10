import {
  Button,
  Card,
  Chip,
  Group,
  Kbd,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  TextInput,
} from '@mantine/core';
import { useDebouncedValue, useHotkeys } from '@mantine/hooks';
import {
  IconCloudOff,
  IconFileImport,
  IconPlus,
  IconSearch,
  IconShirt,
  IconWorldWww,
} from '@tabler/icons-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useCategoriesList, useOptionsList } from '@/api/hisabsar';
import { useTouchMode } from '@/app/touch-mode';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterButton } from '@/components/ui/RouterLinks';
import { useRememberedState } from '@/lib/remembered-filters';

import { useProductPages } from './api';
import { ProductCard } from './ProductCard';

/** Products: search (name, code, fabric or a scanned barcode), filter by category, load more. */
export function ProductsScreen() {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const [search, setSearch] = useRememberedState('products.search', '');
  const searchRef = useRef<HTMLInputElement>(null);
  // `/` jumps to the search, as on every list (plan §12.5 rule 1).
  useHotkeys([['/', () => searchRef.current?.focus()]]);
  const [debounced] = useDebouncedValue(search.trim(), 250);
  const [category, setCategory] = useRememberedState<string | null>('products.category', null);
  // Products switched off ("not on sale") are kept, never deleted; they are listed on their own.
  const [onSale, setOnSale] = useRememberedState<'yes' | 'no'>('products.onSale', 'yes');
  // Only the products chosen for the online catalog (Phase 4).
  const [onlineOnly, setOnlineOnly] = useRememberedState('products.onlineOnly', false);
  const categories = useCategoriesList();
  const options = useOptionsList();
  const pages = useProductPages({
    ...(debounced ? { search: debounced } : {}),
    ...(category ? { category } : {}),
    ...(onSale === 'no' ? { active: false } : {}),
    ...(onlineOnly ? { online: true } : {}),
  });
  const products = pages.data?.pages.flatMap((p) => p.results) ?? [];
  const filtered = Boolean(debounced) || category !== null || onlineOnly;
  const categoryName = (id: string | null) => categories.data?.find((c) => c.id === id)?.name;

  return (
    <>
      <PageHeader
        title={t('products.title')}
        actions={
          <Group gap="sm" wrap="nowrap">
            <RouterButton
              to="/products/import"
              variant="default"
              leftSection={<IconFileImport size={18} stroke={1.75} />}
            >
              {t('productImport.open')}
            </RouterButton>
            <RouterButton to="/products/new" leftSection={<IconPlus size={18} stroke={1.75} />}>
              {t('products.add')}
            </RouterButton>
          </Group>
        }
      />
      <Group mb="md" gap="sm" wrap="wrap">
        <TextInput
          ref={searchRef}
          flex="1 1 18rem"
          leftSection={<IconSearch size={18} stroke={1.75} />}
          rightSection={touch ? null : <Kbd size="xs">/</Kbd>}
          placeholder={t('products.search')}
          aria-label={t('products.search')}
          value={search}
          onChange={(e) => {
            setSearch(e.currentTarget.value);
          }}
        />
        <Select
          w="14rem"
          clearable
          placeholder={t('products.allCategories')}
          aria-label={t('products.category')}
          data={(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          value={category}
          onChange={setCategory}
        />
        <SegmentedControl
          aria-label={t('products.statusFilter')}
          data={[
            { value: 'yes', label: t('products.active') },
            { value: 'no', label: t('products.notOnSale') },
          ]}
          value={onSale}
          onChange={(v) => {
            setOnSale(v === 'no' ? 'no' : 'yes');
          }}
        />
        <Chip
          checked={onlineOnly}
          onChange={setOnlineOnly}
          variant="outline"
          color="teal"
          size={touch ? 'lg' : 'md'}
          icon={<IconWorldWww size={16} stroke={1.75} />}
        >
          {t('products.onlineOnly')}
        </Chip>
      </Group>

      {pages.isPending ? (
        <Stack gap="sm" aria-busy>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} h="5.5rem" radius="lg" />
          ))}
        </Stack>
      ) : pages.isError ? (
        <Card>
          <EmptyState
            icon={IconCloudOff}
            title={t('routeError.title')}
            description={t('routeError.body')}
            action={
              <Button variant="default" onClick={() => void pages.refetch()}>
                {t('routeError.retry')}
              </Button>
            }
          />
        </Card>
      ) : products.length === 0 ? (
        <Card>
          {onSale === 'no' && !filtered ? (
            <EmptyState
              icon={IconShirt}
              title={t('products.noneOffTitle')}
              description={t('products.noneOffBody')}
            />
          ) : filtered ? (
            <EmptyState
              icon={IconSearch}
              title={t('products.noResultsTitle')}
              description={t('products.noResultsBody')}
            />
          ) : (
            <EmptyState
              icon={IconShirt}
              title={t('products.emptyTitle')}
              description={t('products.emptyBody')}
              action={<RouterButton to="/products/new">{t('products.add')}</RouterButton>}
            />
          )}
        </Card>
      ) : (
        <Stack gap="sm">
          <Stack component="ul" gap="sm" p={0} m={0} aria-label={t('products.title')}>
            {products.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                categoryName={categoryName(p.categoryId)}
                options={options.data ?? []}
              />
            ))}
          </Stack>
          {pages.hasNextPage && (
            <Group justify="center" mt="sm">
              <Button
                variant="default"
                loading={pages.isFetchingNextPage}
                onClick={() => void pages.fetchNextPage()}
              >
                {t('products.loadMore')}
              </Button>
            </Group>
          )}
        </Stack>
      )}
    </>
  );
}
