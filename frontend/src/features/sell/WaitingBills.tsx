import { Button, Group, Modal, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconCloudCheck } from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import type { PrintedBill } from '@/components/ui/BillPrint';
import { DateText } from '@/components/ui/DateText';
import { EmptyState } from '@/components/ui/EmptyState';
import { MoneyText } from '@/components/ui/MoneyText';
import { useBillPrint } from '@/components/ui/use-bill-print';
import { formatTime } from '@/lib/calendar';
import { usePreferences } from '@/lib/preferences';
import { deviceDb, type OutboxBill } from '@/lib/offline/db';
import { acceptNewNumber, retryBill } from '@/lib/offline/outbox';

import { printedBill } from './printed-bill';
import classes from './sell.module.css';

/** What the server can say about a refused bill, in plain words (locales: waiting.reason_…). */
const REASONS = [
  'bill_number_invalid',
  'unknown_variant',
  'invalid_discount',
  'totals_mismatch',
  'payments_mismatch',
  'exchange_invalid',
  'exchange_bill_changed',
  'unknown_customer',
  'credit_needs_customer',
  'credit_not_allowed',
  'exchange_credit_bill',
] as const;

function reasonOf(code: string | null) {
  return REASONS.find((r) => r === code) ?? 'other';
}

/** The bill as it was sold, with the item names this device knows and the number it has now. */
async function toPrint(bill: OutboxBill): Promise<PrintedBill> {
  const variants = await deviceDb.variants.bulkGet(bill.sale.lines.map((l) => l.variantId));
  const products = await deviceDb.products.bulkGet(variants.map((v) => v?.productId ?? ''));
  const customer = bill.sale.customerId
    ? ((await deviceDb.customers.get(bill.sale.customerId)) ?? null)
    : null;
  return printedBill({
    customer,
    bill: { ...bill, sale: { ...bill.sale, billNo: bill.newBillNo ?? bill.sale.billNo } },
    giveBack: null,
    changeNpr: bill.sale.payments.reduce(
      (change, p) => change + (p.tenderedNpr ?? p.amountNpr) - p.amountNpr,
      0,
    ),
    lines: bill.sale.lines.flatMap((line, i) => {
      const variant = variants[i];
      const product = products[i];
      if (!variant || !product) return [];
      const { name, nameNe, code } = product;
      const { size, colour } = variant;
      return [
        { variantId: line.variantId, productId: product.id, name, nameNe, code, size, colour },
      ];
    }),
  });
}

/**
 * Bills not settled with the server yet (plan 1C.6), opened from the sync icon. Nothing can be
 * deleted here: "Done" only puts away a bill the server already has.
 */
export function WaitingBills({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const phone = useMediaQuery('(max-width: 36em)');
  const shop = useLiveQuery(() => deviceDb.shop());
  const bills = useLiveQuery(() => deviceDb.outbox.orderBy('createdAt').toArray());
  const { print, sheet } = useBillPrint(shop);

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('waiting.title')}
      size="lg"
      fullScreen={phone}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      {bills?.length === 0 && (
        <EmptyState
          icon={IconCloudCheck}
          title={t('waiting.noneTitle')}
          description={t('waiting.noneBody')}
        />
      )}
      <ul className={classes.waiting}>
        {bills?.map((bill) => (
          <li key={bill.clientUuid}>
            <Group justify="space-between" wrap="nowrap">
              <Text fw={600} className="hs-num">
                {bill.newBillNo ?? bill.sale.billNo}
              </Text>
              <MoneyText value={bill.sale.totals.totalNpr} fw={600} />
            </Group>
            <Text size="sm" c={hs('text2')}>
              <DateText value={bill.sale.billedAt} />,{' '}
              {formatTime(new Date(bill.sale.billedAt), { nepaliDigits })}
            </Text>
            <Text size="sm" mt="xs" c={bill.status === 'refused' ? hs('dangerText') : hs('text')}>
              {bill.status === 'pending' && t('waiting.pending')}
              {bill.status === 'refused' && t(`waiting.reason_${reasonOf(bill.refusedCode)}`)}
              {bill.status === 'renumbered' &&
                t('waiting.renumbered', { number: bill.sale.billNo })}
            </Text>
            <Group justify="flex-end" gap="sm" mt="xs">
              {bill.status === 'refused' && (
                <Button variant="default" onClick={() => void retryBill(deviceDb, bill.clientUuid)}>
                  {t('waiting.retry')}
                </Button>
              )}
              {bill.status === 'renumbered' && (
                <Button
                  variant="default"
                  onClick={() => void acceptNewNumber(deviceDb, bill.clientUuid)}
                >
                  {t('waiting.done')}
                </Button>
              )}
              <Button
                variant={bill.status === 'renumbered' ? 'filled' : 'default'}
                onClick={() => void toPrint(bill).then(print)}
              >
                {t('checkout.print')}
              </Button>
            </Group>
          </li>
        ))}
      </ul>
      {sheet}
    </Modal>
  );
}
