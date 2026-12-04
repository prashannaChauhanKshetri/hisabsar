import { Button, Drawer, Skeleton, Stack, Text } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useSalesRetrieve } from '@/api/hisabsar';
import type { SaleDetail } from '@/api/model';
import { hs } from '@/app/tokens';
import { BillPaper, type PrintedBill } from '@/components/ui/BillPrint';
import { DateText } from '@/components/ui/DateText';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';
import { useBillPrint } from '@/components/ui/use-bill-print';

import classes from './bills.module.css';
import { CancelBillDialog } from './CancelBillDialog';

function printedBill(sale: SaleDetail): PrintedBill {
  return {
    ...sale,
    lines: sale.lines.map((line) => ({
      ...line,
      name: line.productName,
      nameNe: line.productNameNe,
      code: line.productCode,
    })),
    changeNpr: sale.payments.reduce((sum, p) => sum + p.changeNpr, 0),
    cancelled: sale.status === 'CANCELLED',
  };
}

interface BillDrawerProps {
  id: string;
  canCancel: boolean;
  onClose: () => void;
}

/** One bill, as it was printed: print a copy for the customer, or cancel it. */
export function BillDrawer({ id, canCancel, onClose }: BillDrawerProps) {
  const { t } = useTranslation();
  const [cancelling, setCancelling] = useState(false);
  const sale = useSalesRetrieve(id);
  const { print, sheet } = useBillPrint(sale.data?.shop);
  return (
    <Drawer
      opened
      onClose={onClose}
      position="right"
      size="md"
      title={sale.data?.billNo ?? t('bills.title')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      {sale.isPending ? (
        <Skeleton h="24rem" />
      ) : sale.isError ? (
        <ErrorAlert>{t(`errors.${sale.error.code}`)}</ErrorAlert>
      ) : (
        <Stack gap="md">
          {sale.data.soldBy && (
            <Text size="sm" c={hs('text2')}>
              {t('bills.soldBy', { name: sale.data.soldBy })}
            </Text>
          )}
          {sale.data.printedBillNo && (
            <Text size="sm">{t('bills.printedAs', { number: sale.data.printedBillNo })}</Text>
          )}
          {sale.data.status === 'CANCELLED' && <Cancelled sale={sale.data} />}
          <div className={classes.paper}>
            <BillPaper bill={printedBill(sale.data)} shop={sale.data.shop} />
          </div>
          <Button
            leftSection={<IconPrinter size={18} stroke={1.75} />}
            onClick={() => void print({ ...printedBill(sale.data), copy: true })}
          >
            {t('bills.printCopy')}
          </Button>
          {canCancel && sale.data.status === 'COMPLETED' && (
            <Button
              variant="default"
              onClick={() => {
                setCancelling(true);
              }}
            >
              {t('bills.cancel')}
            </Button>
          )}
          {cancelling && (
            <CancelBillDialog
              sale={sale.data}
              onClose={() => {
                setCancelling(false);
              }}
            />
          )}
        </Stack>
      )}
      {sheet}
    </Drawer>
  );
}

function Cancelled({ sale }: { sale: SaleDetail }) {
  const { t } = useTranslation();
  return (
    <div>
      <Text fw={600} c={hs('dangerText')}>
        {t('bills.cancelled')}: {sale.cancelReason}
      </Text>
      <Text size="sm" c={hs('text2')}>
        <DateText value={sale.cancelledAt ?? sale.billedAt} inherit />
        {sale.cancelledBy && ` · ${sale.cancelledBy}`}
      </Text>
      {sale.refunds.map((refund) => (
        <Text key={refund.method} size="sm" c={hs('text2')}>
          {t('bills.givenBack', { method: t(`bills.${refund.method}`) })}{' '}
          <MoneyText value={refund.amountNpr} inherit />
        </Text>
      ))}
    </div>
  );
}
