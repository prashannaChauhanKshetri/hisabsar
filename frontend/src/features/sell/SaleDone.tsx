import { Button, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { IconBrandWhatsapp, IconCircleCheck, IconPrinter } from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import type { Shop } from '@/api/model';
import { hs } from '@/app/tokens';
import { billText, whatsappLink } from '@/components/ui/bill-text';
import { MoneyText } from '@/components/ui/MoneyText';

import type { CompletedSale } from './CheckoutPanel';
import { printedBill } from './printed-bill';
import classes from './sell.module.css';

interface SaleDoneProps {
  sale: CompletedSale;
  shop: Shop;
  onPrint: () => void;
  onNewSale: () => void;
}

/**
 * After Complete sale (plan §3a, §12.5 rule 4): the bill number, the change to give (large), Print
 * bill, Send on WhatsApp when the customer has a mobile (Q29), and New sale as the main button.
 * Enter starts the next sale: New sale has the focus.
 */
export function SaleDone({ sale, shop, onPrint, onNewSale }: SaleDoneProps) {
  const { t } = useTranslation();
  // The message is in English like the paper bill, whatever language the screen is in.
  const { t: tEn } = useTranslation(undefined, { lng: 'en' });
  const whatsapp =
    sale.customer && whatsappLink(sale.customer.phone, billText(printedBill(sale), shop, tEn));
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
        {/* Side by side from a small tablet up; one under the other on a phone, so neither is cut. */}
        <SimpleGrid cols={whatsapp ? { base: 1, sm: 2 } : 1} spacing="xs">
          <Button
            variant="default"
            leftSection={<IconPrinter size={20} stroke={1.75} />}
            onClick={onPrint}
          >
            {t('checkout.print')}
          </Button>
          {whatsapp && (
            // Opens WhatsApp on this device with the bill typed in; the cashier presses send.
            <Button
              component="a"
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              variant="default"
              leftSection={<IconBrandWhatsapp size={20} stroke={1.75} />}
            >
              {t('checkout.whatsapp')}
            </Button>
          )}
        </SimpleGrid>
        <Button ref={newSaleRef} size="xl" fullWidth onClick={onNewSale}>
          {t('checkout.newSale')}
        </Button>
      </Stack>
    </div>
  );
}
