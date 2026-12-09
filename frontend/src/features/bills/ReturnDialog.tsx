import { ActionIcon, Button, Checkbox, Group, Modal, Stack, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { IconMinus, IconPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  getCustomersDetailQueryKey,
  getSalesListQueryKey,
  getSalesRetrieveQueryKey,
  useCustomersDetail,
  useSalesReturn,
} from '@/api/hisabsar';
import type { RefundMethodEnum, SaleDetail } from '@/api/model';
import { hs } from '@/app/tokens';
import { TOUCH_TARGET, useTouchMode } from '@/app/touch-mode';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';
import { shareOf } from '@/lib/bill-maths';
import { daysSince } from '@/lib/calendar';
import { useExchange } from '@/lib/exchange';
import { localName } from '@/lib/local-name';

import classes from './bills.module.css';
import { creditLeft } from './credit';
import { RefundFields } from './RefundFields';
import { useDigits } from '@/lib/use-digits';

interface Back {
  qty: number;
  damaged: boolean;
}

/** Take chosen items back from a bill (plan 1D.3). The server checks and recomputes everything. */
export function ReturnDialog({ sale, onClose }: { sale: SaleDetail; onClose: () => void }) {
  const digits = useDigits();
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const touch = useTouchMode();
  const phone = useMediaQuery('(max-width: 36em)');
  const save = useSalesReturn();
  // One key for this return: pressing again after a lost answer cannot take the items back twice.
  const [clientUuid] = useState(() => crypto.randomUUID());
  const [back, setBack] = useState<Record<string, Back>>({});
  const paidBy = sale.payments[0]?.method;
  const [method, setMethod] = useState<RefundMethodEnum>(paidBy === 'QR_STATIC' ? paidBy : 'CASH');
  const navigate = useNavigate();
  const startExchange = useExchange((s) => s.start);
  const [qrSent, setQrSent] = useState(false);

  const chosen = sale.lines.flatMap((line) => {
    const b = back[line.id];
    return b && b.qty > 0 ? [{ line, ...b }] : [];
  });
  const totalNpr = chosen.reduce(
    (sum, { line, qty }) => sum + shareOf(line.totalNpr, line.qty, line.returnedQty, qty),
    0,
  );
  // Q12: items back from a bill on credit come off what the customer owes first, as the server
  // will do it: up to the bill's credit not yet taken off, and never below what they owe.
  const givenCredit = sale.payments.some((p) => p.method === 'CREDIT');
  const onCredit = creditLeft(sale);
  const customer = useCustomersDetail(sale.customerId ?? '', {
    query: { enabled: onCredit > 0 && sale.customerId !== null },
  });
  const owes = customer.data ? Math.max(customer.data.balanceNpr, 0) : onCredit;
  const offCredit = Math.min(totalNpr, onCredit, owes);
  const moneyNpr = totalNpr - offCredit;
  const qrNpr = method === 'QR_STATIC' ? moneyNpr : 0;
  const days = daysSince(new Date(sale.billedAt));
  const step = touch ? { size: TOUCH_TARGET } : {};
  // Once sent, the choices are fixed. The server may have saved them although the answer was lost,
  // and the same key with other items would be answered with the first return.
  const sent = !save.isIdle;

  const close = () => {
    if (save.isPending) return;
    // After a failure, what is left to return is unknown until the bill is read again.
    if (save.isError) {
      void queryClient.resetQueries({ queryKey: getSalesRetrieveQueryKey(sale.id) });
    }
    onClose();
  };

  const change = (id: string, next: Back) => {
    setBack((b) => ({ ...b, [id]: next }));
    setQrSent(false); // the amount changed
  };

  // The items pay for new ones on Sell; nothing is saved until that bill is.
  const exchange = () => {
    startExchange({
      saleId: sale.id,
      billNo: sale.billNo,
      creditNpr: totalNpr,
      items: chosen.map(({ line, qty, damaged }) => ({
        saleLineId: line.id,
        qty,
        damaged,
        name: line.productName,
        nameNe: line.productNameNe,
        size: line.size,
        colour: line.colour,
      })),
    });
    onClose();
    void navigate({ to: '/sell' });
  };

  const submit = () => {
    save.mutate(
      {
        saleId: sale.id,
        data: {
          clientUuid,
          refundMethod: method,
          lines: chosen.map(({ line, qty, damaged }) => ({ saleLineId: line.id, qty, damaged })),
        },
      },
      {
        onSuccess: (saved) => {
          queryClient.setQueryData(getSalesRetrieveQueryKey(sale.id), saved);
          void queryClient.invalidateQueries({ queryKey: getSalesListQueryKey() });
          if (sale.customerId) {
            void queryClient.invalidateQueries({
              queryKey: getCustomersDetailQueryKey(sale.customerId),
            });
          }
          notifications.show({ message: t('bills.returnDone'), withCloseButton: false });
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      opened
      onClose={close}
      fullScreen={phone}
      title={t('bills.returnTitle', { number: sale.billNo })}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <Stack gap="md">
        <Text size="sm">
          {days === 0 ? t('bills.soldToday') : t('bills.soldDaysAgo', { count: days })}
        </Text>
        <ul className={classes.list}>
          {sale.lines.map((line) => {
            const left = line.qty - line.returnedQty;
            const { qty, damaged } = back[line.id] ?? { qty: 0, damaged: false };
            const name = localName(
              { name: line.productName, nameNe: line.productNameNe },
              i18n.language,
            );
            const item = `${name} (${line.size}, ${line.colour})`;
            return (
              <li key={line.id} className={classes.returnLine}>
                <Group justify="space-between" wrap="nowrap">
                  <div>
                    <Text size="sm" fw={600}>
                      {item}
                    </Text>
                    <Text size="sm" c={hs('text2')}>
                      {t('bills.lineSold', { count: line.qty })}
                      {line.returnedQty > 0 &&
                        ` · ${t('bills.lineReturned', { count: line.returnedQty })}`}
                    </Text>
                  </div>
                  <Group gap={4} wrap="nowrap">
                    <ActionIcon
                      {...step}
                      variant="default"
                      aria-label={t('sell.less', { name: item })}
                      disabled={sent || qty === 0}
                      onClick={() => {
                        change(line.id, { qty: qty - 1, damaged });
                      }}
                    >
                      <IconMinus size={16} stroke={1.75} />
                    </ActionIcon>
                    <Text
                      w="2rem"
                      ta="center"
                      fw={600}
                      className="hs-num"
                      role="status"
                      aria-label={t('sell.qty', { name: item })}
                    >
                      {digits(qty)}
                    </Text>
                    <ActionIcon
                      {...step}
                      variant="default"
                      aria-label={t('sell.more', { name: item })}
                      disabled={sent || qty >= left}
                      onClick={() => {
                        change(line.id, { qty: qty + 1, damaged });
                      }}
                    >
                      <IconPlus size={16} stroke={1.75} />
                    </ActionIcon>
                  </Group>
                </Group>
                {qty > 0 && (
                  <Checkbox
                    mt="sm"
                    size={touch ? 'lg' : 'sm'}
                    iconColor={hs('onPrimary')}
                    label={t('bills.damaged')}
                    description={t('bills.damagedHelp')}
                    disabled={sent}
                    checked={damaged}
                    onChange={(e) => {
                      change(line.id, { qty, damaged: e.currentTarget.checked });
                    }}
                  />
                )}
              </li>
            );
          })}
        </ul>
        {onCredit > 0 && (
          <Text size="sm" c={hs('text2')}>
            {t('bills.returnCredit', { name: sale.customerName })}
          </Text>
        )}
        {offCredit > 0 && (
          <Text size="sm" fw={600}>
            {t('bills.offWhatIsOwed', { name: sale.customerName })}{' '}
            <MoneyText value={offCredit} inherit />
          </Text>
        )}
        {moneyNpr > 0 && (
          <RefundFields
            choices={['CASH', 'QR_STATIC']}
            disabled={sent}
            value={method}
            onChange={(value) => {
              if (value !== 'paid') setMethod(value);
            }}
            cashNpr={moneyNpr - qrNpr}
            qrNpr={qrNpr}
            qrSent={qrSent}
            onQrSent={setQrSent}
          />
        )}
        {givenCredit && chosen.length > 0 && (
          <Text size="sm" c={hs('text2')}>
            {t('bills.noExchangeOnCredit')}
          </Text>
        )}
        {save.error && <ErrorAlert>{t(`errors.${save.error.code}`)}</ErrorAlert>}
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={close}>
            {t('products.cancel')}
          </Button>
          {!givenCredit && (
            <Button variant="default" disabled={sent || chosen.length === 0} onClick={exchange}>
              {t('bills.exchange')}
            </Button>
          )}
          <Button
            disabled={chosen.length === 0 || (qrNpr > 0 && !qrSent)}
            loading={save.isPending}
            onClick={submit}
          >
            {t('bills.takeBack')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
