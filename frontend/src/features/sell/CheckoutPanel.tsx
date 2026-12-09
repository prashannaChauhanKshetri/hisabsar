import {
  ActionIcon,
  Button,
  Checkbox,
  Collapse,
  Group,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { IconArrowLeft, IconChevronDown, IconChevronUp, IconUserPlus } from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { RefundMethodEnum, Shop } from '@/api/model';
import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { MoneyText } from '@/components/ui/MoneyText';
import type { BillAmounts, Discount } from '@/lib/bill-maths';
import type { DeviceRegister } from '@/lib/device';
import { type Exchange, exchangeRequest } from '@/lib/exchange';
import { localName } from '@/lib/local-name';
import { formatNpr } from '@/lib/money';
import { owedHere } from '@/lib/offline/customers';
import { deviceDb, type OutboxBill } from '@/lib/offline/db';
import { saveSale } from '@/lib/offline/outbox';
import { usePreferences } from '@/lib/preferences';

import { type CartCustomer, type CartLine, itemCount } from './cart-store';
import { Keypad } from './Keypad';
import {
  type PayMethod,
  type PaymentDraft,
  quickAmounts,
  settle,
  settleByExchange,
  withCredit,
} from './payment';
import classes from './sell.module.css';
import { useDigits } from '@/lib/use-digits';

export interface CompletedSale {
  bill: OutboxBill;
  changeNpr: number;
  /** An exchange: what goes back to the customer, and how. */
  giveBack: { amountNpr: number; method: RefundMethodEnum } | null;
  /** Names, sizes and colours for the printed bill, as they were sold. */
  lines: Pick<
    CartLine,
    'variantId' | 'productId' | 'name' | 'nameNe' | 'code' | 'size' | 'colour'
  >[];
  /** Who the bill names, if anyone (2D). */
  customer: CartCustomer | null;
}

interface CheckoutPanelProps {
  amounts: BillAmounts;
  lines: CartLine[];
  billDiscount: Discount | null;
  shop: Shop;
  register: DeviceRegister;
  /** Items brought back that pay part of this bill (1D.4). */
  exchange: Exchange | null;
  /** Who the bill names (2D); credit needs one. */
  customer: CartCustomer | null;
  /** May give credit (sales.credit). */
  canGiveCredit: boolean;
  onChooseCustomer: () => void;
  touch: boolean;
  onBack: () => void;
  onCompleted: (sale: CompletedSale) => void;
}

/**
 * Paying (plan §3a): the amount, how it is paid, and Complete sale. The bill is saved on this device
 * first (the outbox); nothing here waits for the network.
 */
export function CheckoutPanel({
  amounts,
  lines,
  billDiscount,
  shop,
  register,
  exchange,
  customer,
  canGiveCredit,
  onChooseCustomer,
  touch,
  onBack,
  onCompleted,
}: CheckoutPanelProps) {
  const digits = useDigits();
  const { t, i18n } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const [draft, setDraft] = useState<PaymentDraft>({
    method: 'cash',
    cashNpr: null,
    qrConfirmed: false,
    paidNowBy: 'cash',
  });
  const owed = useLiveQuery(
    () => (customer ? owedHere(deviceDb, customer.id) : Promise.resolve(0)),
    [customer?.id],
  );
  const [showLines, setShowLines] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const [refundMethod, setRefundMethod] = useState<RefundMethodEnum>('CASH');
  const [refundSent, setRefundSent] = useState(false);

  const billTotal = amounts.totalNpr;
  // In an exchange, the returned items pay first; `total` is what is left to pay.
  const credit = exchange ? Math.min(exchange.creditNpr, billTotal) : 0;
  const total = billTotal - credit;
  const giveBackNpr = exchange ? exchange.creditNpr - credit : 0;
  const quick = quickAmounts(total);
  const settlement =
    exchange && total === 0
      ? settleByExchange(billTotal, giveBackNpr, { method: refundMethod, sent: refundSent })
      : withCredit(settle(total, draft, customer !== null), credit);
  const onCreditNpr = draft.method === 'credit' ? Math.max(total - (draft.cashNpr ?? 0), 0) : 0;
  const npr = (value: number) => formatNpr(value, { nepaliDigits });
  const methods: { value: PayMethod; label: string }[] = [
    { value: 'cash', label: t('checkout.cash') },
    { value: 'qr', label: t('checkout.qr') },
    { value: 'split', label: t('checkout.split') },
    ...(canGiveCredit ? [{ value: 'credit' as const, label: t('checkout.credit') }] : []),
  ];
  const setCash = (cashNpr: number | null) => {
    setDraft((d) => ({ ...d, cashNpr }));
  };

  const complete = () => {
    if (!settlement.ready || saving) return;
    setSaving(true);
    setFailed(false);
    saveSale(deviceDb, {
      registerId: register.id,
      registerCode: register.code,
      billPrefix: shop.billPrefix,
      vatMode: shop.vatMode,
      vatRateBp: shop.vatRateBp,
      billDiscount,
      lines: lines.map((l) => ({
        variantId: l.variantId,
        qty: l.qty,
        unitPriceNpr: l.unitPriceNpr,
        discount: l.discount,
      })),
      payments: settlement.payments,
      customerId: customer?.id ?? null,
      ...(exchange ? { exchange: exchangeRequest(exchange, refundMethod) } : {}),
    })
      .then((bill) => {
        onCompleted({
          bill,
          changeNpr: settlement.changeNpr,
          giveBack: giveBackNpr > 0 ? { amountNpr: giveBackNpr, method: refundMethod } : null,
          lines,
          customer,
        });
      })
      .catch(() => {
        setFailed(true);
        setSaving(false);
      });
  };

  const reason = settlement.ready
    ? null
    : settlement.reason === 'cash_short'
      ? t('checkout.reason_cash_short', { amount: npr(settlement.shortNpr) })
      : t(`checkout.reason_${settlement.reason}`);

  /** The cash box, then `between` (quick amounts), then the pad on touch screens. */
  const cashInput = (label: string, between?: ReactNode) => (
    <Stack gap="xs">
      <MoneyInput
        label={label}
        size="lg"
        value={draft.cashNpr}
        onChange={setCash}
        // Typed on a keyboard; on touch screens the pad below types, not the phone's keyboard.
        readOnly={touch}
        data-autofocus={touch ? undefined : true}
        classNames={{ input: classes.cashInput }}
      />
      {between}
      {touch && <Keypad value={draft.cashNpr} onChange={setCash} />}
    </Stack>
  );

  const qrTick = (amount: number) => (
    <Checkbox
      size="lg"
      iconColor={hs('onPrimary')}
      label={t('checkout.qrPaid', { amount: npr(amount) })}
      description={t('checkout.qrHelp')}
      checked={draft.qrConfirmed}
      onChange={(event) => {
        const qrConfirmed = event.currentTarget.checked;
        setDraft((d) => ({ ...d, qrConfirmed }));
      }}
    />
  );

  return (
    <form
      className={classes.checkout}
      onSubmit={(event) => {
        event.preventDefault();
        complete();
      }}
    >
      <Group className={classes.cartHead} gap="xs" wrap="nowrap">
        <ActionIcon
          variant="subtle"
          color="teal"
          aria-label={t('checkout.back')}
          onClick={onBack}
          type="button"
        >
          <IconArrowLeft size={20} stroke={1.75} />
        </ActionIcon>
        <Title order={2} size="h4">
          {t('checkout.title')}
        </Title>
      </Group>

      <div className={classes.checkoutBody}>
        <Stack gap="md">
          <div>
            <Text size="sm" c={hs('text2')}>
              {giveBackNpr > 0 ? t('checkout.giveBack') : t('checkout.toPay')}
            </Text>
            <MoneyText
              value={giveBackNpr > 0 ? giveBackNpr : total}
              className={classes.grandTotal}
              c={hs('text')}
            />
            {exchange && (
              <Text size="sm" c={hs('text2')} className="hs-num">
                {t('checkout.exchangeSum', {
                  total: npr(billTotal),
                  credit: npr(exchange.creditNpr),
                })}
              </Text>
            )}
            <Text size="sm" c={hs('text2')}>
              {shop.vatMode === 'none'
                ? `${t('checkout.estimate')} · ${t('checkout.notTaxInvoice')}`
                : t('checkout.taxInvoice')}
            </Text>
          </div>

          <div>
            <UnstyledButton
              type="button"
              onClick={() => {
                setShowLines((s) => !s);
              }}
              aria-expanded={showLines}
              className={classes.foldRow}
            >
              <Text size="sm" fw={500} c={hs('text')}>
                {t('sell.items', { count: itemCount(lines) })}
              </Text>
              {showLines ? (
                <IconChevronUp size={18} stroke={1.75} />
              ) : (
                <IconChevronDown size={18} stroke={1.75} />
              )}
            </UnstyledButton>
            <Collapse expanded={showLines}>
              <Stack gap={6} pt="xs">
                {lines.map((line, i) => (
                  <Group key={line.variantId} justify="space-between" wrap="nowrap" gap="sm">
                    <Text size="sm" c={hs('text2')}>
                      {localName(line, i18n.language)} · {line.size} · {line.colour}{' '}
                      <span className="hs-num">× {digits(line.qty)}</span>
                    </Text>
                    <MoneyText
                      value={
                        (amounts.lines[i]?.grossNpr ?? 0) - (amounts.lines[i]?.lineDiscountNpr ?? 0)
                      }
                      size="sm"
                    />
                  </Group>
                ))}
                {amounts.discountNpr > 0 && (
                  <Group justify="space-between">
                    <Text size="sm" c={hs('text2')}>
                      {t('sell.discountTotal')}
                    </Text>
                    <Text size="sm" className="hs-num" c={hs('successText')}>
                      −{npr(amounts.discountNpr)}
                    </Text>
                  </Group>
                )}
                {amounts.vatNpr > 0 && (
                  <Group justify="space-between">
                    <Text size="sm" c={hs('text2')}>
                      {shop.vatMode === 'included'
                        ? t('sell.vatIncluded', { rate: String(shop.vatRateBp / 100) })
                        : t('sell.vatAdded', { rate: String(shop.vatRateBp / 100) })}
                    </Text>
                    <MoneyText value={amounts.vatNpr} size="sm" />
                  </Group>
                )}
              </Stack>
            </Collapse>
          </div>

          {exchange && total === 0 ? (
            giveBackNpr > 0 ? (
              <>
                <SegmentedControl
                  fullWidth
                  size="lg"
                  aria-label={t('checkout.giveBackHow')}
                  styles={{ root: { background: hs('border') } }}
                  data={[
                    { value: 'CASH', label: t('checkout.cash') },
                    { value: 'QR_STATIC', label: t('checkout.qr') },
                  ]}
                  value={refundMethod}
                  onChange={(value) => {
                    setRefundMethod(value);
                    setRefundSent(false);
                  }}
                />
                {refundMethod === 'CASH' ? (
                  <Text c={hs('text')}>{t('bills.giveCash', { amount: npr(giveBackNpr) })}</Text>
                ) : (
                  <Checkbox
                    size="lg"
                    iconColor={hs('onPrimary')}
                    label={t('bills.qrSent', { amount: npr(giveBackNpr) })}
                    description={t('bills.qrSentHelp')}
                    checked={refundSent}
                    onChange={(event) => {
                      setRefundSent(event.currentTarget.checked);
                    }}
                  />
                )}
              </>
            ) : (
              <Text c={hs('text')}>{t('checkout.nothingToPay')}</Text>
            )
          ) : (
            <>
              <SegmentedControl
                fullWidth
                size="lg"
                aria-label={t('checkout.method')}
                // The default track is the panel's own colour, which would hide it.
                styles={{ root: { background: hs('border') } }}
                data={methods}
                value={draft.method}
                onChange={(method) => {
                  // A tick for one amount must not carry over to another; nor does cash handed
                  // over become a part paid now on credit.
                  setDraft((d) => ({
                    ...d,
                    method,
                    qrConfirmed: false,
                    cashNpr: method === 'credit' || d.method === 'credit' ? null : d.cashNpr,
                  }));
                }}
              />

              {draft.method === 'cash' && (
                <>
                  {cashInput(
                    t('checkout.cashReceived'),
                    <SimpleGrid
                      cols={quick.length}
                      spacing="xs"
                      role="group"
                      aria-label={t('checkout.quickAmounts')}
                    >
                      {quick.map((amount) => (
                        <Button
                          key={amount}
                          type="button"
                          variant={draft.cashNpr === amount ? 'light' : 'default'}
                          color="teal"
                          px="xs"
                          className="hs-num"
                          onClick={() => {
                            setCash(amount);
                          }}
                        >
                          {npr(amount)}
                        </Button>
                      ))}
                    </SimpleGrid>,
                  )}
                </>
              )}

              {draft.method === 'qr' && qrTick(total)}

              {draft.method === 'credit' &&
                (customer ? (
                  <>
                    {cashInput(t('checkout.paidNow'))}
                    {(draft.cashNpr ?? 0) > 0 && (draft.cashNpr ?? 0) < total && (
                      <>
                        <SegmentedControl
                          fullWidth
                          aria-label={t('checkout.paidNowBy')}
                          styles={{ root: { background: hs('border') } }}
                          data={[
                            { value: 'cash', label: t('checkout.cash') },
                            { value: 'qr', label: t('checkout.qr') },
                          ]}
                          value={draft.paidNowBy ?? 'cash'}
                          onChange={(paidNowBy) => {
                            setDraft((d) => ({ ...d, paidNowBy, qrConfirmed: false }));
                          }}
                        />
                        {draft.paidNowBy === 'qr' && qrTick(draft.cashNpr ?? 0)}
                      </>
                    )}
                    {onCreditNpr > 0 && (
                      <div className={classes.creditSum}>
                        <Group justify="space-between" wrap="nowrap">
                          <Text c={hs('text2')}>{t('checkout.onCredit')}</Text>
                          <MoneyText value={onCreditNpr} fw={700} />
                        </Group>
                        {owed !== undefined && (
                          <Text size="sm" c={hs('text2')}>
                            {t('checkout.willOwe', {
                              name: customer.name,
                              amount: npr(owed + onCreditNpr),
                            })}
                          </Text>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <Stack gap="xs" align="flex-start">
                    <Text c={hs('text')}>{t('checkout.creditNeedsCustomer')}</Text>
                    <Button
                      type="button"
                      variant="default"
                      leftSection={<IconUserPlus size={18} stroke={1.75} />}
                      onClick={onChooseCustomer}
                    >
                      {t('checkout.chooseCustomer')}
                    </Button>
                  </Stack>
                ))}

              {draft.method === 'split' && (
                <>
                  {cashInput(t('checkout.cashPart'))}
                  {draft.cashNpr !== null && draft.cashNpr > 0 && draft.cashNpr < total && (
                    <>
                      <Group justify="space-between">
                        <Text c={hs('text2')}>{t('checkout.qrPart')}</Text>
                        <MoneyText value={total - draft.cashNpr} fw={600} />
                      </Group>
                      {qrTick(total - draft.cashNpr)}
                    </>
                  )}
                </>
              )}
            </>
          )}
        </Stack>
      </div>

      <div className={classes.totals}>
        {total > 0 && draft.method === 'cash' && settlement.ready && (
          // In the footer, never scrolled away: the largest number once the cash covers the bill.
          <Stack gap={0} mb="sm">
            <Text size="sm" c={hs('text2')}>
              {settlement.changeNpr > 0 ? t('checkout.change') : t('checkout.noChange')}
            </Text>
            {settlement.changeNpr > 0 && (
              <MoneyText value={settlement.changeNpr} className={classes.change} c={hs('text')} />
            )}
          </Stack>
        )}
        {failed && (
          <Stack mb="sm">
            <ErrorAlert>{t('checkout.saveFailed')}</ErrorAlert>
          </Stack>
        )}
        <Button type="submit" fullWidth size="xl" disabled={!settlement.ready} loading={saving}>
          {t('checkout.complete')}
        </Button>
        {reason && (
          <Text size="sm" c={hs('text2')} ta="center" mt="xs" aria-live="polite">
            {reason}
          </Text>
        )}
      </div>
    </form>
  );
}
