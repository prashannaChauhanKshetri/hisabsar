import { Button, Drawer, Skeleton, Stack, Text } from '@mantine/core';
import { IconPrinter } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { useSalesRetrieve } from '@/api/hisabsar';
import type { SaleDetail } from '@/api/model';
import { hs } from '@/app/tokens';
import { BillPaper, type PrintedBill } from '@/components/ui/BillPrint';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { useBillPrint } from '@/components/ui/use-bill-print';

import classes from './bills.module.css';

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
  };
}

/** One bill, as it was printed, with a copy to print for the customer. */
export function BillDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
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
          <div className={classes.paper}>
            <BillPaper bill={printedBill(sale.data)} shop={sale.data.shop} />
          </div>
          <Button
            leftSection={<IconPrinter size={18} stroke={1.75} />}
            onClick={() => void print({ ...printedBill(sale.data), copy: true })}
          >
            {t('bills.printCopy')}
          </Button>
        </Stack>
      )}
      {sheet}
    </Drawer>
  );
}
