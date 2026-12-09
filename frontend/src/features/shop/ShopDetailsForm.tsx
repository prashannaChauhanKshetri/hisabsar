import {
  Button,
  Card,
  Group,
  NumberInput,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { useMediaQuery } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { useShopUpdate } from '@/api/hisabsar';
import type { PatchedShopUpdateRequest, Shop } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { fiscalYearOf } from '@/lib/calendar';

import { shopSaved } from './api';
import classes from './shop.module.css';

const PAN = /^[0-9]{9}$/;
const PREFIX = /^[A-Z0-9]{2,6}$/;
const MAX_VAT_PERCENT = 50;
const FOOTER_MAX = 200;
const MAX_OVERDUE_DAYS = 365; // the server's limit

/** The form's values from the server's shop. */
function valuesOf(shop: Shop) {
  return {
    name: shop.name,
    legalName: shop.legalName,
    panVatNo: shop.panVatNo,
    phone: shop.phone,
    address: shop.address,
    vatMode: shop.vatMode,
    // People think in percent; the API counts basis points (1300 = 13 %).
    vatPercent: shop.vatRateBp / 100,
    billPrefix: shop.billPrefix,
    billFooter: shop.billFooter,
    purchaseVatInCost: shop.purchaseVatInCost,
    creditOverdueDays: shop.creditOverdueDays,
  };
}

interface ShopDetailsFormProps {
  shop: Shop;
  /** This device's register code (R1), for the example bill number; R1 when not chosen yet. */
  registerCode: string | null;
}

/** What the bill says about the shop, and how bills are numbered and taxed (plan S2, S4, S5). */
export function ShopDetailsForm({ shop, registerCode }: ShopDetailsFormProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const update = useShopUpdate();
  const detailsId = useId();
  const billsId = useId();
  const purchasesId = useId();
  const customersId = useId();
  const touch = useTouchMode();
  const phone = useMediaQuery('(max-width: 36em)');

  const form = useForm({
    initialValues: valuesOf(shop),
    transformValues: (v) => ({
      ...v,
      name: v.name.trim(),
      legalName: v.legalName.trim(),
      panVatNo: v.panVatNo.trim(),
      phone: v.phone.trim(),
      address: v.address.trim(),
      billPrefix: v.billPrefix.trim().toUpperCase(),
      billFooter: v.billFooter.trim(),
    }),
    validate: {
      name: (v) => (v.trim() ? null : t('shop.nameRequired')),
      panVatNo: (v, values) => {
        const pan = v.trim();
        if (pan && !PAN.test(pan)) return t('shop.panInvalid');
        return !pan && values.vatMode !== 'none' ? t('errors.pan_required') : null;
      },
      vatPercent: (v, values) =>
        values.vatMode === 'none' || (v > 0 && v <= MAX_VAT_PERCENT)
          ? null
          : t('shop.vatRateInvalid'),
      billPrefix: (v) => (PREFIX.test(v.trim().toUpperCase()) ? null : t('shop.prefixInvalid')),
      creditOverdueDays: (v) =>
        Number.isInteger(v) && v >= 1 && v <= MAX_OVERDUE_DAYS
          ? null
          : t('shop.overdueDaysInvalid', { max: MAX_OVERDUE_DAYS }),
    },
  });

  const submit = form.onSubmit((values) => {
    // Only what changed: an untouched prefix is never sent, so a locked one never conflicts.
    const data: PatchedShopUpdateRequest = {};
    if (form.isDirty('name')) data.name = values.name;
    if (form.isDirty('legalName')) data.legalName = values.legalName;
    if (form.isDirty('panVatNo')) data.panVatNo = values.panVatNo;
    if (form.isDirty('phone')) data.phone = values.phone;
    if (form.isDirty('address')) data.address = values.address;
    if (form.isDirty('vatMode')) data.vatMode = values.vatMode;
    if (form.isDirty('vatPercent')) data.vatRateBp = Math.round(values.vatPercent * 100);
    if (form.isDirty('billPrefix')) data.billPrefix = values.billPrefix;
    if (form.isDirty('billFooter')) data.billFooter = values.billFooter;
    if (form.isDirty('purchaseVatInCost')) data.purchaseVatInCost = values.purchaseVatInCost;
    if (form.isDirty('creditOverdueDays')) data.creditOverdueDays = values.creditOverdueDays;
    update.mutate(
      { data },
      {
        onSuccess: (saved) => {
          shopSaved(queryClient, saved);
          // Show what was stored (trimmed, upper-cased); "Save changes" goes quiet until the next edit.
          const stored = valuesOf(saved);
          form.setValues(stored);
          form.resetDirty(stored);
          notifications.show({ message: t('shop.saved'), withCloseButton: false });
        },
        onError: (error) => {
          // The two rules only the server can be sure of land on their own field.
          if (error.code === 'pan_required') {
            form.setFieldError('panVatNo', t('errors.pan_required'));
          } else if (error.code === 'bill_prefix_locked') {
            form.setFieldError('billPrefix', t('errors.bill_prefix_locked'));
          }
        },
      },
    );
  });
  const serverError =
    update.error && !['pan_required', 'bill_prefix_locked'].includes(update.error.code)
      ? update.error.code
      : null;

  const vatOn = form.values.vatMode !== 'none';
  const prefix = form.values.billPrefix.trim().toUpperCase() || shop.billPrefix;
  const example = `${prefix}-${registerCode ?? 'R1'}-${fiscalYearOf(new Date()).code}-000001`;

  return (
    <form onSubmit={submit} noValidate>
      <Stack gap="lg">
        <Card component="section" aria-labelledby={detailsId}>
          <Title order={4} id={detailsId} mb="md">
            {t('shop.details')}
          </Title>
          <Stack gap="md">
            <SimpleGrid minColWidth="12rem" autoFlow="auto-fit">
              <TextInput
                required
                label={t('shop.name')}
                maxLength={120}
                {...form.getInputProps('name')}
              />
              <TextInput
                type="tel"
                label={t('shop.phone')}
                maxLength={20}
                {...form.getInputProps('phone')}
              />
            </SimpleGrid>
            <SimpleGrid minColWidth="12rem" autoFlow="auto-fit">
              <TextInput
                label={t('shop.legalName')}
                description={t('shop.legalNameHelp')}
                maxLength={200}
                {...form.getInputProps('legalName')}
              />
              <TextInput
                label={t('shop.pan')}
                description={t('shop.panHelp')}
                inputMode="numeric"
                maxLength={9}
                className="hs-num"
                {...form.getInputProps('panVatNo')}
              />
            </SimpleGrid>
            <TextInput
              label={t('shop.address')}
              maxLength={250}
              {...form.getInputProps('address')}
            />
          </Stack>
        </Card>

        <Card component="section" aria-labelledby={billsId}>
          <Title order={4} id={billsId} mb="md">
            {t('shop.bills')}
          </Title>
          <Stack gap="md">
            <Stack gap={4}>
              <Text fw={500} size="sm" id={`${billsId}-vat`}>
                {t('shop.vat')}
              </Text>
              <SegmentedControl
                aria-labelledby={`${billsId}-vat`}
                fullWidth
                // Side by side, the three choices do not fit a phone.
                orientation={phone ? 'vertical' : 'horizontal'}
                data={[
                  { value: 'none', label: t('shop.vatNone') },
                  { value: 'included', label: t('shop.vatIncluded') },
                  { value: 'added', label: t('shop.vatAdded') },
                ]}
                value={form.values.vatMode}
                onChange={(mode) => {
                  form.setFieldValue('vatMode', mode);
                  form.clearFieldError('panVatNo');
                }}
              />
              <Text size="sm" c={hs('text2')}>
                {vatOn ? t('shop.vatOnHelp') : t('shop.vatNoneHelp')}
              </Text>
            </Stack>
            {vatOn && (
              <NumberInput
                maw="12rem"
                label={t('shop.vatRate')}
                suffix=" %"
                decimalScale={2}
                min={0}
                max={MAX_VAT_PERCENT}
                allowNegative={false}
                // Typed, not stepped; the tiny arrows would also miss the 48 px touch target.
                hideControls
                {...form.getInputProps('vatPercent')}
              />
            )}
            <TextInput
              maw="20rem"
              label={t('shop.prefix')}
              description={
                shop.billPrefixLocked ? (
                  t('shop.prefixLocked')
                ) : (
                  <Trans
                    i18nKey="shop.prefixHelp"
                    values={{ example }}
                    // One unbroken, tabular bill number, never split across lines.
                    components={{ num: <span className={`hs-num ${classes.whole}`} /> }}
                  />
                )
              }
              maxLength={6}
              readOnly={shop.billPrefixLocked}
              className="hs-num"
              {...form.getInputProps('billPrefix')}
            />
            <Textarea
              label={t('shop.footer')}
              description={t('shop.footerHelp', {
                count: FOOTER_MAX - form.values.billFooter.length,
              })}
              placeholder={t('shop.footerPlaceholder')}
              autosize
              minRows={2}
              maxLength={FOOTER_MAX}
              {...form.getInputProps('billFooter')}
            />
          </Stack>
        </Card>

        <Card component="section" aria-labelledby={purchasesId}>
          <Title order={4} id={purchasesId} mb="md">
            {t('shop.purchases')}
          </Title>
          <Switch
            size={touch ? 'lg' : 'md'}
            label={t('shop.vatInCost')}
            description={t('shop.vatInCostHelp')}
            {...form.getInputProps('purchaseVatInCost', { type: 'checkbox' })}
          />
        </Card>

        <Card component="section" aria-labelledby={customersId}>
          <Title order={4} id={customersId} mb="md">
            {t('shop.customers')}
          </Title>
          <NumberInput
            maw="20rem"
            label={t('shop.overdueDays')}
            description={t('shop.overdueDaysHelp')}
            suffix={` ${t('shop.days')}`}
            min={1}
            max={MAX_OVERDUE_DAYS}
            allowDecimal={false}
            allowNegative={false}
            hideControls
            className="hs-num"
            {...form.getInputProps('creditOverdueDays')}
          />
        </Card>

        {serverError && <ErrorAlert>{t(`errors.${serverError}`)}</ErrorAlert>}
        <Group justify="flex-end">
          <Button type="submit" disabled={!form.isDirty()} loading={update.isPending}>
            {t('shop.saveChanges')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
