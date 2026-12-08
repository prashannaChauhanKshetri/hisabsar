import { Button, Drawer, Group, Skeleton, Stack, Text } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useSalesRetrieve } from '@/api/hisabsar';
import type { SaleDetail } from '@/api/model';
import { hs } from '@/app/tokens';
import { BillPaper } from '@/components/ui/BillPrint';
import { DateText } from '@/components/ui/DateText';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';
import { useBillPrint } from '@/components/ui/use-bill-print';

import classes from './bills.module.css';
import { CancelBillDialog } from './CancelBillDialog';
import { printedBill, returnSlip } from './printed';
import { ReturnDialog } from './ReturnDialog';

interface BillDrawerProps {
  id: string;
  canCancel: boolean;
  canReturn: boolean;
  onClose: () => void;
}

/** One bill, as it was printed: print a copy, take items back, or cancel it. */
export function BillDrawer({ id, canCancel, canReturn, onClose }: BillDrawerProps) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<'cancel' | 'return' | null>(null);
  const sale = useSalesRetrieve(id);
  const { print, sheet } = useBillPrint(sale.data?.shop);
  const closeDialog = () => {
    setDialog(null);
  };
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
      ) : sale.isError && !sale.data ? (
        <ErrorAlert>{t(`errors.${sale.error.code}`)}</ErrorAlert>
      ) : (
        <Stack gap="md">
          {(Boolean(sale.data.soldBy) || Boolean(sale.data.customerName)) && (
            <div>
              {sale.data.customerName && (
                <Text size="sm" fw={600}>
                  {t('bills.forCustomer', { name: sale.data.customerName })}
                </Text>
              )}
              {sale.data.soldBy && (
                <Text size="sm" c={hs('text2')}>
                  {t('bills.soldBy', { name: sale.data.soldBy })}
                </Text>
              )}
            </div>
          )}
          {sale.data.printedBillNo && (
            <Text size="sm">{t('bills.printedAs', { number: sale.data.printedBillNo })}</Text>
          )}
          {sale.data.status === 'CANCELLED' && <Cancelled sale={sale.data} />}
          {sale.data.returns.map((returned) => (
            <Group key={returned.id} justify="space-between" wrap="nowrap">
              <div>
                <Text size="sm" fw={600}>
                  {t('bills.returned')} <MoneyText value={returned.totalNpr} inherit />
                </Text>
                <Text size="sm" c={hs('text2')}>
                  <span className={classes.together}>{returned.returnNo}</span>
                  {' · '}
                  <span className={classes.together}>
                    <DateText value={returned.returnedAt} inherit />
                  </span>
                </Text>
              </div>
              <Button
                flex="none"
                variant="default"
                onClick={() => void print(returnSlip(sale.data, returned))}
              >
                {t('bills.printReturn')}
              </Button>
            </Group>
          ))}
          <div className={classes.paper}>
            <BillPaper bill={printedBill(sale.data)} shop={sale.data.shop} />
          </div>
          <Button
            leftSection={<IconPrinter size={18} stroke={1.75} />}
            onClick={() => void print({ ...printedBill(sale.data), copy: true })}
          >
            {t('bills.printCopy')}
          </Button>
          {sale.data.status === 'COMPLETED' && (
            <Group grow gap="sm">
              {canReturn && sale.data.lines.some((l) => l.returnedQty < l.qty) && (
                <Button
                  variant="default"
                  onClick={() => {
                    setDialog('return');
                  }}
                >
                  {t('bills.return')}
                </Button>
              )}
              {canCancel && sale.data.returns.length === 0 && (
                <Button
                  variant="default"
                  onClick={() => {
                    setDialog('cancel');
                  }}
                >
                  {t('bills.cancel')}
                </Button>
              )}
            </Group>
          )}
          {dialog === 'cancel' && <CancelBillDialog sale={sale.data} onClose={closeDialog} />}
          {dialog === 'return' && <ReturnDialog sale={sale.data} onClose={closeDialog} />}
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
          {refund.method === 'CREDIT'
            ? t('bills.offWhatIsOwed', { name: sale.customerName })
            : t('bills.givenBack', { method: t(`bills.${refund.method}`) })}{' '}
          <MoneyText value={refund.amountNpr} inherit />
        </Text>
      ))}
    </div>
  );
}
