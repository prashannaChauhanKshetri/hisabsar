import { Button, Group, Modal, Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowRight } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { usePurchasesCreate } from '@/api/hisabsar';
import type { Supplier } from '@/api/model';
import { hs } from '@/app/tokens';
import { DateText } from '@/components/ui/DateText';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyText } from '@/components/ui/MoneyText';
import { noonInNepal } from '@/lib/calendar';
import { localName } from '@/lib/local-name';
import { sizeAndColour } from '@/lib/shop-items';

import { purchasingChanged } from './api';
import { costAfter, paidNow, totals, usePurchaseDraft } from './draft';
import classes from './purchasing.module.css';

interface SavePurchaseDialogProps {
  supplier: Supplier;
  /** 0 when the bill shows no VAT. */
  rateBp: number;
  vatInCost: boolean;
  onClose: () => void;
  onSaved: (purchaseId: string) => void;
}

/**
 * The last look before saving (plan §12.5: a final review step): what goes into stock, which costs
 * change, and what will be owed. Saving cannot be undone except by cancelling the purchase.
 */
export function SavePurchaseDialog(props: SavePurchaseDialogProps) {
  const { supplier, rateBp, vatInCost, onClose, onSaved } = props;
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const draft = usePurchaseDraft();
  const create = usePurchasesCreate();
  const sums = totals(draft.lines, rateBp);
  const paid = paidNow(draft, sums.totalNpr);
  const changes = draft.lines
    .map((line) => ({ line, after: costAfter(line.unitCostNpr ?? 0, rateBp, vatInCost) }))
    .filter(({ line, after }) => line.lastCostNpr !== after);

  const save = () => {
    create.mutate(
      {
        data: {
          clientUuid: draft.clientUuid,
          supplierId: supplier.id,
          refNo: draft.refNo.trim(),
          billedOn: draft.billedOn ?? '',
          withVat: draft.withVat,
          lines: draft.lines.map((l) => ({
            variantId: l.variantId,
            qty: l.qty,
            unitCostNpr: l.unitCostNpr ?? 0,
          })),
          paidNpr: paid,
          paidBy: paid > 0 ? draft.paidBy : null,
          note: draft.note.trim(),
        },
      },
      {
        onSuccess: (saved) => {
          purchasingChanged(queryClient);
          notifications.show({
            message: t('purchases.saved', { count: saved.pieces }),
            withCloseButton: false,
          });
          draft.clear();
          onSaved(saved.id);
        },
      },
    );
  };

  return (
    <Modal
      opened
      onClose={onClose}
      size="lg"
      title={t('purchases.reviewTitle')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <Stack gap="md">
        <dl className={classes.details2}>
          <div>
            <dt>{t('purchases.supplier')}</dt>
            <dd>{supplier.name}</dd>
          </div>
          <div>
            <dt>{t('purchases.refNo')}</dt>
            <dd className="hs-num">{draft.refNo.trim()}</dd>
          </div>
          {draft.billedOn && (
            <div>
              <dt>{t('purchases.billedOn')}</dt>
              <dd>
                <DateText value={noonInNepal(draft.billedOn)} inherit />
              </dd>
            </div>
          )}
        </dl>
        <Text>
          {t('purchases.reviewStock', { count: sums.pieces })} (
          {t('purchases.itemCount', { count: draft.lines.length })}).
        </Text>

        <div>
          <Title order={4} size="h5" mb={4}>
            {t('purchases.costChanges', { count: changes.length })}
          </Title>
          {changes.length === 0 ? (
            <Text size="sm" c={hs('text2')}>
              {t('purchases.noCostChanges')}
            </Text>
          ) : (
            <ul className={classes.changes}>
              {changes.map(({ line, after }) => (
                <li key={line.variantId}>
                  <Text span size="sm" className={classes.changeName}>
                    {localName(line, i18n.language)} ·{' '}
                    {sizeAndColour(line) || t('purchases.single')}
                  </Text>
                  <Text span size="sm" className={classes.changeFigures}>
                    {line.lastCostNpr == null ? (
                      <Text span inherit c={hs('text2')}>
                        {t('purchases.noLastCost')}
                      </Text>
                    ) : (
                      <MoneyText value={line.lastCostNpr} inherit c={hs('text2')} />
                    )}
                    <IconArrowRight size={14} stroke={1.75} aria-label={t('purchases.becomes')} />
                    <MoneyText value={after} inherit fw={600} />
                  </Text>
                </li>
              ))}
            </ul>
          )}
        </div>

        <dl className={classes.totals}>
          <div className={classes.grandTotal}>
            <dt>{t('purchases.total')}</dt>
            <dd>
              <MoneyText value={sums.totalNpr} fw={700} />
            </dd>
          </div>
          <div>
            <dt>{t('purchases.paidNow')}</dt>
            <dd>
              <MoneyText value={paid} />
              {paid > 0 && ` · ${t(`purchases.methods.${draft.paidBy}`)}`}
            </dd>
          </div>
          <div>
            <dt>{t('purchases.owedAfter', { supplier: supplier.name })}</dt>
            <dd>
              <MoneyText value={supplier.balanceNpr + sums.totalNpr - paid} fw={600} />
            </dd>
          </div>
        </dl>

        {create.error && <ErrorAlert>{t(`errors.${create.error.code}`)}</ErrorAlert>}
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={onClose}>
            {t('purchases.back')}
          </Button>
          <Button data-autofocus onClick={save} loading={create.isPending}>
            {t('purchases.save')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
