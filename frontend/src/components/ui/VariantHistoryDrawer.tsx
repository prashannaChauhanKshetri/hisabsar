import { Button, Drawer, Group, Skeleton, Stack, Table, Text, Title } from '@mantine/core';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import {
  getVariantsMovementsQueryKey,
  getVariantsPriceChangesQueryKey,
  variantsMovements,
  variantsPriceChanges,
} from '@/api/hisabsar';
import type { Movement } from '@/api/model';
import { hs } from '@/app/tokens';
import { DateText } from '@/components/ui/DateText';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';
import { cursorOf } from '@/lib/cursor';
import { balancesAfter } from '@/lib/stock-balance';

interface VariantHistoryDrawerProps {
  variantId: string;
  /** "Maroon M", for the title. */
  label: string;
  /** What is on hand now: shown, each movement gets the stock it left behind. */
  onHand?: number;
  onClose: () => void;
}

/** Everything that happened to one variant: stock in and out (plan §12.7.5), and its prices. */
export function VariantHistoryDrawer({
  variantId,
  label,
  onHand,
  onClose,
}: VariantHistoryDrawerProps) {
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
        <StockHistory variantId={variantId} onHand={onHand} />
        <PriceHistory variantId={variantId} />
      </Stack>
    </Drawer>
  );
}

/** One variant's stock ledger, newest first, page by page. */
function useMovementPages(variantId: string) {
  return useInfiniteQuery({
    queryKey: [...getVariantsMovementsQueryKey(variantId), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      variantsMovements(variantId, pageParam ? { cursor: pageParam } : {}, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
  });
}

/** One variant's price history, newest first, page by page. */
function usePriceChangePages(variantId: string) {
  return useInfiniteQuery({
    queryKey: [...getVariantsPriceChangesQueryKey(variantId), 'pages'],
    queryFn: ({ pageParam, signal }) =>
      variantsPriceChanges(variantId, pageParam ? { cursor: pageParam } : {}, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => cursorOf(last.next),
  });
}

function StockHistory({ variantId, onHand }: { variantId: string; onHand: number | undefined }) {
  const { t } = useTranslation();
  const pages = useMovementPages(variantId);
  const rows = pages.data?.pages.flatMap((p) => p.results) ?? [];
  const balances =
    onHand === undefined
      ? []
      : balancesAfter(
          rows.map((m) => m.qtyDelta),
          onHand,
        );
  // A correction says why in the shop's language; other movements keep what the server wrote.
  const why = (m: Movement) =>
    m.adjustmentReason
      ? [t(`stock.reasons.${m.adjustmentReason}`), m.note].filter(Boolean).join(': ')
      : m.reason;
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
          <Table.Thead>
            <Table.Tr>
              <Table.Th scope="col">{t('products.when')}</Table.Th>
              <Table.Th scope="col">{t('products.what')}</Table.Th>
              <Table.Th scope="col" ta="right">
                {t('products.change')}
              </Table.Th>
              {onHand !== undefined && (
                <Table.Th scope="col" ta="right">
                  {t('products.balance')}
                </Table.Th>
              )}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((m, i) => (
              <Table.Tr key={m.id}>
                <Table.Td>
                  <DateText value={m.occurredAt} size="sm" />
                </Table.Td>
                <Table.Td>
                  <Text size="sm" fw={600}>
                    {t(`products.kinds.${m.kind}`)}
                  </Text>
                  {why(m) && (
                    <Text size="sm" c={hs('text2')}>
                      {why(m)}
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
                {onHand !== undefined && (
                  <Table.Td ta="right" className="hs-num">
                    {balances[i]}
                  </Table.Td>
                )}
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
