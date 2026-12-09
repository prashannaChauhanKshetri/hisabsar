import { ActionIcon, Card, Stack, Table, Text, Tooltip, VisuallyHidden } from '@mantine/core';
import {
  IconAdjustmentsHorizontal,
  IconAlertCircle,
  IconAlertTriangle,
  IconCircleOff,
  IconHistory,
} from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { StockItem } from '@/api/model';
import { hs } from '@/app/tokens';
import { MoneyText } from '@/components/ui/MoneyText';
import { VariantHistoryDrawer } from '@/components/ui/VariantHistoryDrawer';
import { localName } from '@/lib/local-name';
import { sizeAndColour } from '@/lib/shop-items';

import { AdjustDialog } from './AdjustDialog';
import { groupByDesign, type StockStatus, stockStatus } from './stock';
import classes from './stock.module.css';
import { useDigits } from '@/lib/use-digits';

interface StockListProps {
  items: StockItem[];
  canAdjust: boolean;
}

type Open = { kind: 'adjust' | 'history'; item: StockItem } | null;

/** One card per design; in it, each size and colour with what is on hand. */
export function StockList({ items, canAdjust }: StockListProps) {
  const digits = useDigits();
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState<Open>(null);
  const label = (item: StockItem) => sizeAndColour(item) || t('stock.single');
  const fullLabel = (item: StockItem) => `${localName(item, i18n.language)} ${label(item)}`;

  return (
    <>
      <Stack component="ul" gap="sm" p={0} m={0} aria-label={t('nav.stock')}>
        {groupByDesign(items).map((group) => (
          <Card component="li" key={group.productId} className={classes.design}>
            <div className={classes.designHead}>
              <Text fw={600}>{localName(group, i18n.language)}</Text>
              <Text size="sm" c={hs('text2')}>
                {[group.code, group.category].filter(Boolean).join(' · ')}
              </Text>
            </div>
            <Table verticalSpacing="xs" horizontalSpacing="md">
              <Table.Thead className={classes.head}>
                <Table.Tr>
                  <Table.Th scope="col">{t('stock.item')}</Table.Th>
                  <Table.Th scope="col" visibleFrom="sm">
                    {t('stock.barcode')}
                  </Table.Th>
                  <Table.Th scope="col" ta="right" visibleFrom="md">
                    {t('stock.price')}
                  </Table.Th>
                  <Table.Th scope="col" ta="right">
                    {t('stock.onHand')}
                  </Table.Th>
                  <Table.Th scope="col">
                    <VisuallyHidden>{t('stock.actions')}</VisuallyHidden>
                  </Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {group.items.map((item) => (
                  <Table.Tr key={item.variantId}>
                    <Table.Td>{label(item)}</Table.Td>
                    <Table.Td className="hs-num" visibleFrom="sm" c={hs('text2')} translate="no">
                      {item.barcode}
                    </Table.Td>
                    <Table.Td ta="right" visibleFrom="md">
                      <MoneyText value={item.priceNpr} size="sm" />
                    </Table.Td>
                    <Table.Td>
                      <div className={classes.onHand}>
                        <Status status={stockStatus(item)} />
                        <Text span className={`${classes.qty} hs-num`}>
                          {digits(item.onHand)}
                        </Text>
                      </div>
                    </Table.Td>
                    <Table.Td w={1}>
                      <div className={classes.actions}>
                        {canAdjust && (
                          <Tooltip label={t('stock.adjustTitle')} openDelay={400}>
                            <ActionIcon
                              variant="subtle"
                              aria-label={t('stock.correct', { item: fullLabel(item) })}
                              onClick={() => {
                                setOpen({ kind: 'adjust', item });
                              }}
                            >
                              <IconAdjustmentsHorizontal size={18} stroke={1.75} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                        <Tooltip label={t('products.historyColumn')} openDelay={400}>
                          <ActionIcon
                            variant="subtle"
                            aria-label={t('stock.history', { item: fullLabel(item) })}
                            onClick={() => {
                              setOpen({ kind: 'history', item });
                            }}
                          >
                            <IconHistory size={18} stroke={1.75} />
                          </ActionIcon>
                        </Tooltip>
                      </div>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Card>
        ))}
      </Stack>

      {open?.kind === 'adjust' && (
        <AdjustDialog
          item={open.item}
          label={label(open.item)}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
      {open?.kind === 'history' && (
        <VariantHistoryDrawer
          variantId={open.item.variantId}
          label={fullLabel(open.item)}
          onHand={open.item.onHand}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </>
  );
}

const STATUS = {
  low: { icon: IconAlertCircle, colour: 'warningText', label: 'stock.statusLow' },
  out: { icon: IconCircleOff, colour: 'dangerText', label: 'stock.statusOut' },
  below: { icon: IconAlertTriangle, colour: 'dangerText', label: 'stock.statusBelow' },
} as const;

/** Low, out or below zero, as an icon and a word before the figure. */
function Status({ status }: { status: StockStatus | null }) {
  const { t } = useTranslation();
  if (!status) return null;
  const { icon: Icon, colour, label } = STATUS[status];
  return (
    <Text span className={classes.status} c={hs(colour)}>
      <Icon size={14} stroke={1.75} aria-hidden />
      {t(label)}
    </Text>
  );
}
