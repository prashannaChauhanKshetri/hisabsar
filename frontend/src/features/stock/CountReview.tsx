import { Button, Card, Group, Skeleton, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useStockCountsPost, useStockCountsPreview } from '@/api/hisabsar';
import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { localName } from '@/lib/local-name';
import { sizeAndColour } from '@/lib/shop-items';

import { stockChanged } from './api';
import { differences, useCountDraft } from './count';
import { Off } from './Off';

interface CountReviewProps {
  onBack: () => void;
  /** The count was saved: show it. */
  onPosted: (countId: string) => void;
}

/** What was counted against the books, then Post: the books take the counted figures. */
export function CountReview({ onBack, onPosted }: CountReviewProps) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const draft = useCountDraft();
  const preview = useStockCountsPreview();
  const post = useStockCountsPost();
  const [note, setNote] = useState('');
  const ids = draft.items.map((i) => i.variantId).join(',');

  // The books as they are now, for the items counted.
  const { mutate: ask } = preview;
  useEffect(() => {
    if (ids) ask({ data: { variantIds: ids.split(',') } });
  }, [ask, ids]);

  const rows = preview.data ? differences(draft.items, preview.data.items) : [];
  const off = rows.filter((r) => r.off !== 0);
  const more = off.reduce((n, r) => n + Math.max(r.off, 0), 0);
  const fewer = off.reduce((n, r) => n + Math.max(-r.off, 0), 0);

  const submit = () => {
    post.mutate(
      {
        data: {
          clientUuid: draft.clientUuid,
          note: note.trim(),
          lines: draft.items.map((i) => ({ variantId: i.variantId, countedQty: i.counted })),
        },
      },
      {
        onSuccess: (count) => {
          stockChanged(queryClient);
          notifications.show({
            message:
              count.changed === 0
                ? t('stock.postedNone')
                : t('stock.posted', { count: count.changed }),
            withCloseButton: false,
          });
          draft.clear();
          onPosted(count.id);
        },
      },
    );
  };

  return (
    <Card padding="lg">
      <Title order={3} size="h4" mb="xs">
        {t('stock.reviewTitle')}
      </Title>
      {preview.isError ? (
        <Stack gap="md">
          <ErrorAlert>{t(`errors.${preview.error.code}`)}</ErrorAlert>
          <Group>
            <Button variant="default" onClick={onBack}>
              {t('stock.backToCounting')}
            </Button>
          </Group>
        </Stack>
      ) : !preview.data ? (
        <Skeleton h="12rem" aria-busy />
      ) : (
        <Stack gap="md">
          <Text c={hs('text2')}>
            {off.length === 0
              ? t('stock.allMatch')
              : [
                  t('stock.differ', { off: off.length, items: rows.length }),
                  more > 0 && `+${String(more)}`,
                  fewer > 0 && `−${String(fewer)}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
          </Text>
          <Table.ScrollContainer minWidth={420}>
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
                {rows.map((r) => (
                  <Table.Tr key={r.variantId}>
                    <Table.Td>
                      <Text size="sm" fw={600}>
                        {localName(r, i18n.language)}
                      </Text>
                      <Text size="sm" c={hs('text2')}>
                        {[r.code, sizeAndColour(r) || t('stock.single')].join(' · ')}
                      </Text>
                    </Table.Td>
                    <Table.Td ta="right" className="hs-num">
                      {r.expected}
                    </Table.Td>
                    <Table.Td ta="right" className="hs-num">
                      {r.counted}
                    </Table.Td>
                    <Table.Td ta="right">
                      <Off off={r.off} />
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          <Text size="sm" c={hs('text2')}>
            {t('stock.reviewHelp')}
          </Text>
          <TextInput
            label={t('stock.countNote')}
            placeholder={t('stock.countNotePlaceholder')}
            maxLength={200}
            value={note}
            onChange={(e) => {
              setNote(e.currentTarget.value);
            }}
          />
          {post.error && <ErrorAlert>{t(`errors.${post.error.code}`)}</ErrorAlert>}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onBack}>
              {t('stock.backToCounting')}
            </Button>
            <Button loading={post.isPending} onClick={submit}>
              {t('stock.post')}
            </Button>
          </Group>
        </Stack>
      )}
    </Card>
  );
}
