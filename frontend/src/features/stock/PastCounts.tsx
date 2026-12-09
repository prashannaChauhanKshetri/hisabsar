import {
  Button,
  Card,
  Drawer,
  Group,
  Skeleton,
  Stack,
  Table,
  Text,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { useStockCountsDetail } from '@/api/hisabsar';
import type { CountLine, CountSummary } from '@/api/model';
import { hs } from '@/app/tokens';
import { DateText } from '@/components/ui/DateText';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { localName } from '@/lib/local-name';
import { sizeAndColour } from '@/lib/shop-items';

import { useCountPages } from './api';
import { Off } from './Off';
import classes from './stock.module.css';
import { useDigits } from '@/lib/use-digits';

interface PastCountsProps {
  openCount: string | null;
  onOpenCount: (countId: string | null) => void;
}

/** Counts posted before, newest first; each opens with what was counted. */
export function PastCounts({ openCount, onOpenCount }: PastCountsProps) {
  const { t } = useTranslation();
  const pages = useCountPages();
  const counts = pages.data?.pages.flatMap((p) => p.results) ?? [];
  return (
    <Card padding="lg">
      <Title order={3} size="h4" mb="xs">
        {t('stock.pastCounts')}
      </Title>
      {pages.isPending ? (
        <Skeleton h="8rem" aria-busy />
      ) : pages.isError ? (
        <ErrorAlert>{t(`errors.${pages.error.code}`)}</ErrorAlert>
      ) : counts.length === 0 ? (
        <Text size="sm" c={hs('text2')}>
          {t('stock.noPastCounts')}
        </Text>
      ) : (
        <Stack component="ul" gap={0} p={0} m={0} className={classes.plainList}>
          {counts.map((c) => (
            <li key={c.id}>
              <PastCount
                count={c}
                onOpen={() => {
                  onOpenCount(c.id);
                }}
              />
            </li>
          ))}
        </Stack>
      )}
      {pages.hasNextPage && (
        <Group justify="center" mt="sm">
          <Button
            variant="default"
            loading={pages.isFetchingNextPage}
            onClick={() => void pages.fetchNextPage()}
          >
            {t('stock.loadMore')}
          </Button>
        </Group>
      )}
      {openCount && (
        <CountDrawer
          countId={openCount}
          onClose={() => {
            onOpenCount(null);
          }}
        />
      )}
    </Card>
  );
}

function PastCount({ count, onOpen }: { count: CountSummary; onOpen: () => void }) {
  const { t } = useTranslation();
  return (
    <UnstyledButton className={classes.pastCount} onClick={onOpen}>
      <Group justify="space-between" wrap="nowrap" gap="sm">
        <DateText value={count.postedAt} size="sm" fw={600} />
        <Text size="sm" c={count.changed > 0 ? hs('text') : hs('text2')} className="hs-num">
          {count.changed > 0
            ? t('stock.correctedCount', { count: count.changed })
            : t('stock.matches')}
        </Text>
      </Group>
      <Text size="sm" c={hs('text2')}>
        {[
          t('stock.countedItems', { count: count.items }),
          count.postedBy && t('stock.by', { name: count.postedBy }),
          count.note,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
    </UnstyledButton>
  );
}

/** One count: every item counted, those that differed first. */
function CountDrawer({ countId, onClose }: { countId: string; onClose: () => void }) {
  const digits = useDigits();
  const { t, i18n } = useTranslation();
  const query = useStockCountsDetail(countId);
  const off = (l: CountLine) => l.countedQty - l.expectedQty;
  const lines = [...(query.data?.lines ?? [])].sort(
    (a, b) => Number(off(b) === 0) - Number(off(a) === 0),
  );
  return (
    <Drawer
      opened
      onClose={onClose}
      position="right"
      size="lg"
      title={t('stock.countOf')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      {query.isPending ? (
        <Skeleton h="12rem" aria-busy />
      ) : query.isError ? (
        <ErrorAlert>{t(`errors.${query.error.code}`)}</ErrorAlert>
      ) : (
        <Stack gap="md">
          <div>
            <DateText value={query.data.postedAt} fw={600} />
            <Text size="sm" c={hs('text2')}>
              {[
                t('stock.countedItems', { count: query.data.items }),
                t('stock.countedPieces', { count: query.data.counted }),
                query.data.postedBy && t('stock.by', { name: query.data.postedBy }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {query.data.note && <Text size="sm">{query.data.note}</Text>}
          </div>
          <Table verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th scope="col">{t('stock.item')}</Table.Th>
                <Table.Th scope="col" ta="right">
                  {t('stock.books')}
                </Table.Th>
                <Table.Th scope="col" ta="right">
                  {t('stock.counted')}
                </Table.Th>
                <Table.Th scope="col" ta="right">
                  {t('stock.difference')}
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {lines.map((l) => (
                <Table.Tr key={l.variantId}>
                  <Table.Td>
                    <Text size="sm" fw={600}>
                      {localName(l, i18n.language)}
                    </Text>
                    <Text size="sm" c={hs('text2')}>
                      {[l.code, sizeAndColour(l) || t('stock.single')].join(' · ')}
                    </Text>
                  </Table.Td>
                  <Table.Td ta="right" className="hs-num">
                    {digits(l.expectedQty)}
                  </Table.Td>
                  <Table.Td ta="right" className="hs-num">
                    {digits(l.countedQty)}
                  </Table.Td>
                  <Table.Td ta="right">
                    <Off off={off(l)} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Stack>
      )}
    </Drawer>
  );
}
