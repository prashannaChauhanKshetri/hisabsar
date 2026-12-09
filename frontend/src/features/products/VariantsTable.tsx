import {
  ActionIcon,
  Group,
  Paper,
  Stack,
  Switch,
  Table,
  Text,
  useMantineTheme,
  VisuallyHidden,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconHistory, IconPencil } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useVariantsUpdate } from '@/api/hisabsar';
import type { Option, Product, Variant } from '@/api/model';
import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';
import { VariantHistoryDrawer } from '@/components/ui/VariantHistoryDrawer';

import { variantSaved } from './api';
import { sortVariants } from './variant-grid';
import { type MoneyField, VariantMoneyDialog } from './VariantMoneyDialog';
import { useDigits } from '@/lib/use-digits';

export interface ProductPermissions {
  /** catalog.edit */
  canEdit: boolean;
  /** prices.edit */
  canEditPrice: boolean;
  /** cost_price.view */
  canSeeCost: boolean;
}

interface VariantsTableProps extends ProductPermissions {
  product: Product;
  options: Option[];
}

type Open =
  | { kind: 'money'; variant: Variant; field: MoneyField }
  | { kind: 'history'; variant: Variant }
  | null;

/** Every size and colour of a product: barcode, price, cost, stock, on sale, and its history. */
export function VariantsTable({
  product,
  options,
  canEdit,
  canEditPrice,
  canSeeCost,
}: VariantsTableProps) {
  const digits = useDigits();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const update = useVariantsUpdate();
  const [open, setOpen] = useState<Open>(null);
  const label = (v: Variant) =>
    [v.colour, v.size].filter(Boolean).join(' ') || t('products.single');
  // Eight columns do not fit a phone: there each variant becomes a short stacked row.
  const theme = useMantineTheme();
  const phone = !useMediaQuery(`(min-width: ${theme.breakpoints.sm})`, false, {
    getInitialValueInEffect: false,
  });
  const variants = sortVariants(product.variants, options);

  // The controls of one variant, shared by the table and the phone list.
  const price = (v: Variant) => (
    <Group gap={4} justify="flex-end" wrap="nowrap">
      <MoneyText value={v.priceNpr} fw={600} />
      {canEditPrice && (
        <ActionIcon
          variant="subtle"
          aria-label={t('products.changePrice', { variant: label(v) })}
          onClick={() => {
            setOpen({ kind: 'money', variant: v, field: 'price' });
          }}
        >
          <IconPencil size={18} stroke={1.75} />
        </ActionIcon>
      )}
    </Group>
  );
  const cost = (v: Variant) => (
    <Group gap={4} justify="flex-end" wrap="nowrap">
      {v.costNpr == null ? (
        <Text span c={hs('text3')} aria-label={t('products.costShort')}>
          —
        </Text>
      ) : (
        <MoneyText value={v.costNpr} />
      )}
      {canEdit && (
        <ActionIcon
          variant="subtle"
          aria-label={t('products.changeCost', { variant: label(v) })}
          onClick={() => {
            setOpen({ kind: 'money', variant: v, field: 'cost' });
          }}
        >
          <IconPencil size={18} stroke={1.75} />
        </ActionIcon>
      )}
    </Group>
  );
  // Selling more than recorded is allowed (P8); the shortfall shows in orange.
  const stockColour = (v: Variant) => (v.onHand < 0 ? hs('warningText') : hs('text'));
  const onSale = (v: Variant) => (
    <Switch
      aria-label={t('products.onSaleOf', { variant: label(v) })}
      checked={v.isActive}
      disabled={!canEdit || update.isPending}
      onChange={(e) => {
        update.mutate(
          { variantId: v.id, data: { isActive: e.currentTarget.checked } },
          {
            onSuccess: (saved) => {
              variantSaved(queryClient, product.id, saved);
            },
          },
        );
      }}
    />
  );
  const history = (v: Variant) => (
    <ActionIcon
      variant="subtle"
      aria-label={t('products.history', { variant: label(v) })}
      onClick={() => {
        setOpen({ kind: 'history', variant: v });
      }}
    >
      <IconHistory size={18} stroke={1.75} />
    </ActionIcon>
  );

  return (
    <>
      {update.error && <ErrorAlert>{t(`errors.${update.error.code}`)}</ErrorAlert>}
      {phone ? (
        <Stack component="ul" gap="xs" p={0} m={0} aria-label={t('products.tabVariants')}>
          {variants.map((v) => (
            <Paper component="li" key={v.id} p="sm" radius="md" bg={hs('surface')}>
              <Group justify="space-between" wrap="nowrap" align="flex-start">
                <Stack gap={0}>
                  <Text fw={600}>{label(v)}</Text>
                  <Text size="sm" c={hs('text2')} className="hs-num" translate="no">
                    {v.barcode}
                  </Text>
                </Stack>
                {price(v)}
              </Group>
              <Group justify="space-between" wrap="nowrap" mt="xs">
                <Text size="sm" c={stockColour(v)}>
                  {t('products.inStock', { count: v.onHand })}
                </Text>
                <Group gap="xs" wrap="nowrap">
                  {onSale(v)}
                  {history(v)}
                </Group>
              </Group>
              {canSeeCost && (
                <Group justify="space-between" wrap="nowrap" mt="xs">
                  <Text size="sm" c={hs('text2')}>
                    {t('products.costShort')}
                  </Text>
                  {cost(v)}
                </Group>
              )}
            </Paper>
          ))}
        </Stack>
      ) : (
        <Table.ScrollContainer minWidth={canSeeCost ? 760 : 640}>
          <Table verticalSpacing="sm" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th scope="col">{t('products.colour')}</Table.Th>
                <Table.Th scope="col">{t('products.size')}</Table.Th>
                <Table.Th scope="col">{t('products.barcode')}</Table.Th>
                <Table.Th scope="col" ta="right">
                  {t('products.price')}
                </Table.Th>
                {canSeeCost && (
                  <Table.Th scope="col" ta="right">
                    {t('products.costShort')}
                  </Table.Th>
                )}
                <Table.Th scope="col" ta="right">
                  {t('products.onHand')}
                </Table.Th>
                <Table.Th scope="col">{t('products.active')}</Table.Th>
                <Table.Th scope="col">
                  <VisuallyHidden>{t('products.historyColumn')}</VisuallyHidden>
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {variants.map((v) => (
                <Table.Tr key={v.id}>
                  <Table.Td>{v.colour || '—'}</Table.Td>
                  <Table.Td>{v.size || '—'}</Table.Td>
                  <Table.Td className="hs-num" translate="no">
                    {v.barcode}
                  </Table.Td>
                  <Table.Td>{price(v)}</Table.Td>
                  {canSeeCost && <Table.Td>{cost(v)}</Table.Td>}
                  <Table.Td ta="right" className="hs-num">
                    <Text span c={stockColour(v)}>
                      {digits(v.onHand)}
                    </Text>
                  </Table.Td>
                  <Table.Td>{onSale(v)}</Table.Td>
                  <Table.Td>{history(v)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}

      {open?.kind === 'money' && (
        <VariantMoneyDialog
          productId={product.id}
          variant={open.variant}
          label={label(open.variant)}
          field={open.field}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
      {open?.kind === 'history' && (
        <VariantHistoryDrawer
          variantId={open.variant.id}
          label={label(open.variant)}
          onHand={open.variant.onHand}
          onClose={() => {
            setOpen(null);
          }}
        />
      )}
    </>
  );
}
