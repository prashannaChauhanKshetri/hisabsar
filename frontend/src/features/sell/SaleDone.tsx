import { Button, Stack, Text, Title } from '@mantine/core';
import { IconCircleCheck, IconPrinter } from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { MoneyText } from '@/components/ui/MoneyText';

import type { CompletedSale } from './CheckoutPanel';
import classes from './sell.module.css';

interface SaleDoneProps {
  sale: CompletedSale;
  onPrint: () => void;
  onNewSale: () => void;
}

/**
 * After Complete sale (plan §3a): the bill number, the change to give (large), Print bill, and New
 * sale as the main button. Enter starts the next sale: New sale has the focus.
 */
export function SaleDone({ sale, onPrint, onNewSale }: SaleDoneProps) {
  const { t } = useTranslation();
  const newSaleRef = useRef<HTMLButtonElement>(null);
  const creditNpr = sale.bill.sale.payments
    .filter((p) => p.method === 'CREDIT')
    .reduce((n, p) => n + p.amountNpr, 0);
  // Shown in place of the checkout inside the same panel, so focus is moved here by hand.
  useEffect(() => {
    newSaleRef.current?.focus();
  }, []);
  return (
    <div className={classes.checkout}>
      <div className={classes.checkoutBody}>
        <Stack align="center" gap="xs" ta="center" pt="xl">
          <IconCircleCheck size={56} stroke={1.75} className={classes.doneIcon} aria-hidden />
          <Title order={2} size="h3">
            {t('checkout.saved')}
          </Title>
          <Text className="hs-num" fw={600} c={hs('text')} size="lg">
            {sale.bill.sale.billNo}
          </Text>
          <Text size="sm" c={hs('text2')} maw="22rem">
            {t('checkout.savedHelp')}
          </Text>
          {sale.giveBack && (
            <Stack gap={0} mt="lg" align="center">
              <Text size="sm" c={hs('text2')}>
                {sale.giveBack.method === 'CASH'
                  ? t('checkout.giveBackCash')
                  : t('checkout.giveBackQr')}
              </Text>
              <MoneyText
                value={sale.giveBack.amountNpr}
                className={classes.change}
                c={hs('text')}
              />
            </Stack>
          )}
          {creditNpr > 0 && sale.customer && (
            <Stack gap={0} mt="lg" align="center">
              <Text size="sm" c={hs('text2')}>
                {t('checkout.onCreditFor', { name: sale.customer.name })}
              </Text>
              <MoneyText value={creditNpr} className={classes.change} c={hs('text')} />
            </Stack>
          )}
          {sale.changeNpr > 0 && (
            <Stack gap={0} mt="lg" align="center">
              <Text size="sm" c={hs('text2')}>
                {t('checkout.change')}
              </Text>
              <MoneyText value={sale.changeNpr} className={classes.change} c={hs('text')} />
            </Stack>
          )}
        </Stack>
      </div>
      <Stack className={classes.totals} gap="xs">
        <Button
          variant="default"
          leftSection={<IconPrinter size={20} stroke={1.75} />}
          onClick={onPrint}
        >
          {t('checkout.print')}
        </Button>
        <Button ref={newSaleRef} size="xl" fullWidth onClick={onNewSale}>
          {t('checkout.newSale')}
        </Button>
      </Stack>
    </div>
  );
}
