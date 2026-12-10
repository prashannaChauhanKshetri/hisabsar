import {
  Button,
  Card,
  Group,
  Image,
  Kbd,
  SegmentedControl,
  Skeleton,
  Stack,
  Switch,
  Text,
  TextInput,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { useDebouncedValue, useHotkeys } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconCloudOff, IconSearch, IconShirt, IconWorldWww } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useProductsUpdate } from '@/api/hisabsar';
import type { Product } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { EmptyState } from '@/components/ui/EmptyState';
import { MoneyText } from '@/components/ui/MoneyText';
import { localName } from '@/lib/local-name';
import { useRememberedState } from '@/lib/remembered-filters';

import { productChosen, useCatalogProductPages } from './api';
import classes from './online-catalog.module.css';

type Show = 'all' | 'shown' | 'hidden';

/** Every product on sale, with a switch: shown in the online catalog or not (the owner chooses). */
export function CatalogProducts({ shownCount, canEdit }: { shownCount: number; canEdit: boolean }) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const titleId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  useHotkeys([['/', () => searchRef.current?.focus()]]);
  const [search, setSearch] = useRememberedState('onlineCatalog.search', '');
  const [debounced] = useDebouncedValue(search.trim(), 250);
  const [show, setShow] = useRememberedState<Show>('onlineCatalog.show', 'all');
  const pages = useCatalogProductPages({
    ...(debounced ? { search: debounced } : {}),
    ...(show === 'all' ? {} : { online: show === 'shown' }),
  });
  const products = pages.data?.pages.flatMap((p) => p.results) ?? [];

  return (
    <Card component="section" aria-labelledby={titleId}>
      <Stack gap="md">
        <Group justify="space-between" align="baseline" gap="xs">
          <Title order={2} size="h4" id={titleId}>
            {t('onlineCatalog.products')}
          </Title>
          <Text size="sm" c={hs('text2')}>
            {t('onlineCatalog.shown', { count: shownCount })}
          </Text>
        </Group>
        <Group gap="sm" wrap="wrap">
          <TextInput
            ref={searchRef}
            flex="1 1 16rem"
            leftSection={<IconSearch size={18} stroke={1.75} />}
            rightSection={touch ? null : <Kbd size="xs">/</Kbd>}
            placeholder={t('onlineCatalog.search')}
            aria-label={t('onlineCatalog.search')}
            value={search}
            onChange={(e) => {
              setSearch(e.currentTarget.value);
            }}
          />
          <SegmentedControl
            aria-label={t('onlineCatalog.filter')}
            data={[
              { value: 'all', label: t('onlineCatalog.all') },
              { value: 'shown', label: t('onlineCatalog.shownOnly') },
              { value: 'hidden', label: t('onlineCatalog.hiddenOnly') },
            ]}
            value={show}
            onChange={(v) => {
              setShow(v === 'shown' || v === 'hidden' ? v : 'all');
            }}
          />
        </Group>

        {pages.isPending ? (
          <Stack gap="xs" aria-busy>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} h="3.5rem" radius="md" />
            ))}
          </Stack>
        ) : pages.isError ? (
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
        ) : products.length === 0 ? (
          debounced || show === 'hidden' ? (
            <EmptyState
              icon={IconSearch}
              title={t('onlineCatalog.noMatchTitle')}
              description={t('onlineCatalog.noMatchBody')}
            />
          ) : (
            <EmptyState
              icon={IconWorldWww}
              title={t('onlineCatalog.noneTitle')}
              description={t('onlineCatalog.noneBody')}
            />
          )
        ) : (
          <>
            <ul className={classes.rows}>
              {products.map((product) => (
                <ProductRow key={product.id} product={product} canEdit={canEdit} />
              ))}
            </ul>
            {pages.hasNextPage && (
              <Group justify="center">
                <Button
                  variant="default"
                  loading={pages.isFetchingNextPage}
                  onClick={() => void pages.fetchNextPage()}
                >
                  {t('onlineCatalog.loadMore')}
                </Button>
              </Group>
            )}
          </>
        )}
      </Stack>
    </Card>
  );
}

function ProductRow({ product, canEdit }: { product: Product; canEdit: boolean }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  // Callbacks on the hook, not on mutate(): the row unmounts while a new search loads,
  // and mutate()'s own callbacks would then be dropped (the save, but no toast).
  const update = useProductsUpdate({
    mutation: {
      onSuccess: (saved, { data }) => {
        productChosen(queryClient, saved);
        const shown = localName(saved, i18n.language);
        notifications.show({
          message: data?.showOnline
            ? t('onlineCatalog.turnedOn', { name: shown })
            : t('onlineCatalog.turnedOff', { name: shown }),
          withCloseButton: false,
        });
      },
      onError: (error) => {
        notifications.show({
          color: 'red',
          message: t(`errors.${error.code}`, { defaultValue: t('errors.unknown') }),
          withCloseButton: false,
        });
      },
    },
  });
  const name = localName(product, i18n.language);
  const cover = product.photos.find((p) => !p.colour) ?? product.photos[0];
  const prices = product.variants.map((v) => v.priceNpr);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const stock = product.variants.reduce((n, v) => n + v.onHand, 0);

  const toggle = (showOnline: boolean) => {
    update.mutate({ productId: product.id, data: { showOnline } });
  };

  return (
    <li className={classes.row}>
      {cover ? (
        <Image src={cover.thumbUrl} alt="" w="3rem" h="3rem" radius="md" fit="cover" />
      ) : (
        <ThemeIcon size="3rem" radius="md" variant="light" color="teal" aria-hidden>
          <IconShirt size={22} stroke={1.75} />
        </ThemeIcon>
      )}
      <div className={classes.what}>
        <Text size="sm" fw={600} c={hs('text')} lineClamp={1}>
          {name}
        </Text>
        <Text size="xs" c={hs('text2')}>
          <span className="hs-num" translate="no">
            {product.code}
          </span>
          {' · '}
          <MoneyText value={min} size="xs" />
          {max !== min && (
            <>
              {'–'}
              <MoneyText value={max} size="xs" />
            </>
          )}
          {' · '}
          {t('products.inStock', { count: stock })}
        </Text>
      </div>
      <Switch
        aria-label={t('onlineCatalog.toggle', { name })}
        checked={update.isPending ? Boolean(update.variables.data?.showOnline) : product.showOnline}
        disabled={!canEdit || update.isPending}
        onChange={(e) => {
          toggle(e.currentTarget.checked);
        }}
      />
    </li>
  );
}
