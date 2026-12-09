import { Button, Drawer, Group, Skeleton, Stack, Table, Text } from '@mantine/core';
import { IconBarcode } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { usePurchasesDetail } from '@/api/hisabsar';
import type { PurchaseDetail } from '@/api/model';
import { hs } from '@/app/tokens';
import { DateText } from '@/components/ui/DateText';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';
import { RouterAnchor, RouterButton } from '@/components/ui/RouterLinks';
import { noonInNepal } from '@/lib/calendar';
import { localName } from '@/lib/local-name';
import { sizeAndColour } from '@/lib/shop-items';

import { CancelPurchaseDialog } from './CancelPurchaseDialog';
import { PaidWord } from './PurchasesScreen';
import classes from './purchasing.module.css';
import { useDigits } from '@/lib/use-digits';

/** One purchase as entered: its lines, totals and payment; print its labels, or cancel it. */
export function PurchaseDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
  const purchase = usePurchasesDetail(id);
  const [cancelling, setCancelling] = useState(false);
  return (
    <Drawer
      opened
      onClose={onClose}
      position="right"
      size="lg"
      title={
        purchase.data ? t('purchases.billNo', { number: purchase.data.refNo }) : t('nav.purchases')
      }
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      {purchase.isPending ? (
        <Skeleton h="24rem" />
      ) : purchase.isError && !purchase.data ? (
        <ErrorAlert>{t(`errors.${purchase.error.code}`)}</ErrorAlert>
      ) : (
        <Stack gap="md">
          <Facts purchase={purchase.data} />
          {purchase.data.status === 'CANCELLED' && <Cancelled purchase={purchase.data} />}
          <Lines purchase={purchase.data} />
          <Totals purchase={purchase.data} />
          {purchase.data.status === 'POSTED' && (
            <Group grow gap="sm">
              <RouterButton
                to="/labels"
                search={{ purchase: purchase.data.id }}
                leftSection={<IconBarcode size={18} stroke={1.75} />}
              >
                {t('purchases.printLabels')}
              </RouterButton>
              <Button
                variant="default"
                onClick={() => {
                  setCancelling(true);
                }}
              >
                {t('purchases.cancel')}
              </Button>
            </Group>
          )}
          {cancelling && (
            <CancelPurchaseDialog
              purchase={purchase.data}
              onClose={() => {
                setCancelling(false);
              }}
            />
          )}
        </Stack>
      )}
    </Drawer>
  );
}

function Facts({ purchase }: { purchase: PurchaseDetail }) {
  const { t } = useTranslation();
  return (
    <dl className={classes.details2}>
      <div>
        <dt>{t('purchases.supplier')}</dt>
        <dd>
          <RouterAnchor to="/suppliers/$supplierId" params={{ supplierId: purchase.supplierId }}>
            {purchase.supplierName}
          </RouterAnchor>
        </dd>
      </div>
      <div>
        <dt>{t('purchases.billedOn')}</dt>
        <dd>
          <DateText value={noonInNepal(purchase.billedOn)} inherit />
        </dd>
      </div>
      <div>
        <dt>{t('purchases.entered')}</dt>
        <dd>
          <DateText value={purchase.enteredAt} inherit />
          {purchase.enteredBy && ` · ${purchase.enteredBy}`}
        </dd>
      </div>
      {purchase.note && (
        <div>
          <dt>{t('purchases.note')}</dt>
          <dd>{purchase.note}</dd>
        </div>
      )}
    </dl>
  );
}

function Cancelled({ purchase }: { purchase: PurchaseDetail }) {
  const { t } = useTranslation();
  return (
    <div>
      <Text fw={600} c={hs('dangerText')}>
        {t('purchases.cancelled')}: {purchase.cancelReason}
      </Text>
      <Text size="sm" c={hs('text2')}>
        <DateText value={purchase.cancelledAt ?? purchase.enteredAt} inherit />
        {purchase.cancelledBy && ` · ${purchase.cancelledBy}`}
      </Text>
    </div>
  );
}

function Lines({ purchase }: { purchase: PurchaseDetail }) {
  const digits = useDigits();
  const { t, i18n } = useTranslation();
  return (
    <Table.ScrollContainer minWidth="28rem">
      <Table verticalSpacing="xs" className={classes.lines}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t('purchases.item')}</Table.Th>
            <Table.Th ta="right">{t('purchases.qty')}</Table.Th>
            <Table.Th ta="right">{t('purchases.costEach')}</Table.Th>
            <Table.Th ta="right">{t('purchases.amount')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {purchase.lines.map((line) => (
            <Table.Tr key={line.variantId}>
              <Table.Td>
                <Text size="sm" fw={600}>
                  {localName(line, i18n.language)}
                </Text>
                <Text size="xs" c={hs('text2')}>
                  {[line.code, sizeAndColour(line)].filter(Boolean).join(' · ')}
                </Text>
              </Table.Td>
              <Table.Td ta="right" className="hs-num">
                {digits(line.qty)}
              </Table.Td>
              <Table.Td ta="right">
                <MoneyText value={line.unitCostNpr} size="sm" />
                {line.costSetNpr !== line.unitCostNpr && (
                  <Text size="xs" c={hs('text2')}>
                    {t('purchases.withVatCost')} <MoneyText value={line.costSetNpr} inherit />
                  </Text>
                )}
              </Table.Td>
              <Table.Td ta="right">
                <MoneyText value={line.lineTotalNpr} size="sm" />
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

function Totals({ purchase }: { purchase: PurchaseDetail }) {
  const digits = useDigits();
  const { t } = useTranslation();
  const cancelled = purchase.status === 'CANCELLED';
  return (
    <dl className={classes.totals}>
      <div>
        <dt>{t('purchases.piecesLabel')}</dt>
        <dd className="hs-num">{digits(purchase.pieces)}</dd>
      </div>
      {purchase.withVat && (
        <>
          <div>
            <dt>{t('purchases.subtotal')}</dt>
            <dd>
              <MoneyText value={purchase.subtotalNpr} />
            </dd>
          </div>
          <div>
            <dt>{t('purchases.vat', { rate: purchase.vatRateBp / 100 })}</dt>
            <dd>
              <MoneyText value={purchase.vatNpr} />
            </dd>
          </div>
        </>
      )}
      <div className={classes.grandTotal}>
        <dt>{t('purchases.total')}</dt>
        <dd>
          <MoneyText
            value={purchase.totalNpr}
            fw={700}
            {...(cancelled ? { td: 'line-through' } : {})}
          />
        </dd>
      </div>
      <div>
        <dt>{t('purchases.paidWhenEntered')}</dt>
        <dd>
          <PaidWord total={purchase.totalNpr} paid={purchase.paidNpr} inherit />
          {purchase.payments[0] && ` · ${t(`purchases.methods.${purchase.payments[0].method}`)}`}
        </dd>
      </div>
    </dl>
  );
}
