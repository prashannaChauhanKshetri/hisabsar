import { Button, Drawer, Group, Skeleton, Stack, Table, Text, Title } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { DateText } from '@/components/ui/DateText';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';

import { useMovementPages, usePriceChangePages } from './api';

interface VariantHistoryDrawerProps {
  variantId: string;
  /** "Maroon M", for the title. */
  label: string;
  onClose: () => void;
}

/** Everything that happened to one variant: stock in and out (plan §12.7.5), and its prices. */
export function VariantHistoryDrawer({ variantId, label, onClose }: VariantHistoryDrawerProps) {
  const { t } = useTranslation();
  return (
    <Drawer
      opened
      onClose={onClose}
      position="right"
      size="lg"
      title={t('products.history', { variant: label })}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <Stack gap="xl">
        <StockHistory variantId={variantId} />
        <PriceHistory variantId={variantId} />
      </Stack>
    </Drawer>
  );
}

function StockHistory({ variantId }: { variantId: string }) {
  const { t } = useTranslation();
  const pages = useMovementPages(variantId);
  const rows = pages.data?.pages.flatMap((p) => p.results) ?? [];
  return (
    <section aria-labelledby="stock-history">
      <Title order={3} size="h4" mb="sm" id="stock-history">
        {t('products.stockHistory')}
      </Title>
      {pages.isPending ? (
        <Skeleton h="6rem" />
      ) : pages.isError ? (
        <ErrorAlert>{t(`errors.${pages.error.code}`)}</ErrorAlert>
      ) : rows.length === 0 ? (
        <Text c={hs('text2')}>{t('products.noMovements')}</Text>
      ) : (
        <Table verticalSpacing="sm">
          <Table.Tbody>
            {rows.map((m) => (
              <Table.Tr key={m.id}>
                <Table.Td>
                  <DateText value={m.occurredAt} size="sm" />
                </Table.Td>
                <Table.Td>
                  <Text size="sm" fw={600}>
                    {t(`products.kinds.${m.kind}`)}
                  </Text>
                  {m.reason && (
                    <Text size="sm" c={hs('text2')}>
                      {m.reason}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td ta="right">
                  <Text
                    span
                    fw={600}
                    className="hs-num"
                    c={m.qtyDelta < 0 ? hs('warningText') : hs('successText')}
                  >
                    {m.qtyDelta > 0 ? `+${String(m.qtyDelta)}` : m.qtyDelta}
                  </Text>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      <LoadMore pages={pages} />
    </section>
  );
}

function PriceHistory({ variantId }: { variantId: string }) {
  const { t } = useTranslation();
  const pages = usePriceChangePages(variantId);
  const rows = pages.data?.pages.flatMap((p) => p.results) ?? [];
  return (
    <section aria-labelledby="price-history">
      <Title order={3} size="h4" mb="sm" id="price-history">
        {t('products.priceHistory')}
      </Title>
      {pages.isPending ? (
        <Skeleton h="6rem" />
      ) : pages.isError ? (
        <ErrorAlert>{t(`errors.${pages.error.code}`)}</ErrorAlert>
      ) : rows.length === 0 ? (
        <Text c={hs('text2')}>{t('products.noPriceChanges')}</Text>
      ) : (
        <Table verticalSpacing="sm">
          <Table.Tbody>
            {rows.map((p) => (
              <Table.Tr key={p.id}>
                <Table.Td>
                  <DateText value={p.changedAt} size="sm" />
                </Table.Td>
                <Table.Td>
                  <Group gap={6} wrap="nowrap">
                    <MoneyText value={p.oldPriceNpr} size="sm" c={hs('text2')} td="line-through" />
                    <Text span aria-hidden>
                      →
                    </Text>
                    <MoneyText value={p.newPriceNpr} size="sm" fw={600} />
                  </Group>
                  {(p.reason || p.changedBy) && (
                    <Text size="sm" c={hs('text2')}>
                      {[p.reason, p.changedBy && t('products.by', { name: p.changedBy })]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      <LoadMore pages={pages} />
    </section>
  );
}

interface Paged {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => Promise<unknown>;
}

function LoadMore({ pages }: { pages: Paged }) {
  const { t } = useTranslation();
  if (!pages.hasNextPage) return null;
  return (
    <Group justify="center" mt="sm">
      <Button
        variant="default"
        loading={pages.isFetchingNextPage}
        onClick={() => void pages.fetchNextPage()}
      >
        {t('products.loadMore')}
      </Button>
    </Group>
  );
}
