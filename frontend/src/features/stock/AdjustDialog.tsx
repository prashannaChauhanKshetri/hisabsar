import {
  Button,
  Group,
  Input,
  Modal,
  NumberInput,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArrowRight } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useStockAdjust } from '@/api/hisabsar';
import { AdjustmentReason, type StockItem } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { localName } from '@/lib/local-name';

import { stockChanged } from './api';
import classes from './stock.module.css';
import { useDigits } from '@/lib/use-digits';

const REASONS = Object.values(AdjustmentReason);
const MAX_QTY = 10_000;

interface AdjustDialogProps {
  item: StockItem;
  /** "Maroon · M", or "Single item". */
  label: string;
  onClose: () => void;
}

/**
 * Correct one item's stock with a reason. Damaged and lost take out, found puts back; another
 * reason goes either way and needs a note. Nothing is edited: the correction is a new line in the
 * item's history.
 */
export function AdjustDialog({ item, label, onClose }: AdjustDialogProps) {
  const digits = useDigits();
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const adjust = useStockAdjust();
  const inputSize = useTouchMode() ? 'lg' : 'sm';
  // Made once per dialog: pressing Save again after a lost answer saves the correction once.
  const [clientUuid] = useState(() => crypto.randomUUID());
  const [reason, setReason] = useState<AdjustmentReason>('DAMAGED');
  const [otherWay, setOtherWay] = useState<'out' | 'in'>('out');
  const [qty, setQty] = useState<number | ''>(1);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);

  const way = reason === 'FOUND' ? 'in' : reason === 'OTHER' ? otherWay : 'out';
  const pieces = typeof qty === 'number' ? qty : 0;
  const delta = way === 'in' ? pieces : -pieces;
  const needsNote = reason === 'OTHER' && !note.trim();
  const name = localName(item, i18n.language);

  const save = () => {
    setTried(true);
    if (pieces < 1 || needsNote) return;
    adjust.mutate(
      {
        data: { clientUuid, variantId: item.variantId, qtyDelta: delta, reason, note: note.trim() },
      },
      {
        onSuccess: (saved) => {
          stockChanged(queryClient);
          notifications.show({
            message: t('stock.correctedTo', { item: `${name} ${label}`, qty: saved.onHand }),
            withCloseButton: false,
          });
          onClose();
        },
      },
    );
  };

  return (
    <Modal
      opened
      onClose={onClose}
      title={t('stock.adjustTitle')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Stack gap="md">
          <div>
            <Text fw={600}>{name}</Text>
            <Text size="sm" c={hs('text2')}>
              {[item.code, label].join(' · ')}
            </Text>
          </div>

          {/* Input.Wrapper: the same label size as the inputs below, larger in touch mode. */}
          <Input.Wrapper
            size={inputSize}
            label={t('stock.reason')}
            labelElement="div"
            labelProps={{ id: 'adjust-reason' }}
            description={t(`stock.reasonHelp.${reason}`)}
            inputWrapperOrder={['label', 'input', 'description']}
          >
            <SegmentedControl
              fullWidth
              aria-labelledby="adjust-reason"
              data={REASONS.map((r) => ({ value: r, label: t(`stock.reasons.${r}`) }))}
              value={reason}
              onChange={(value) => {
                setReason(value);
              }}
            />
          </Input.Wrapper>

          {reason === 'OTHER' && (
            <Input.Wrapper
              size={inputSize}
              label={t('stock.direction')}
              labelElement="div"
              labelProps={{ id: 'adjust-way' }}
            >
              <SegmentedControl
                fullWidth
                aria-labelledby="adjust-way"
                data={[
                  { value: 'out', label: t('stock.takeOut') },
                  { value: 'in', label: t('stock.putBack') },
                ]}
                value={otherWay}
                onChange={(value) => {
                  setOtherWay(value === 'in' ? 'in' : 'out');
                }}
              />
            </Input.Wrapper>
          )}

          <NumberInput
            data-autofocus
            label={t('stock.qty')}
            hideControls
            inputMode="numeric"
            min={1}
            max={MAX_QTY}
            allowDecimal={false}
            allowNegative={false}
            clampBehavior="strict"
            value={qty}
            onChange={(value) => {
              setQty(typeof value === 'number' ? value : '');
            }}
            error={tried && pieces < 1 ? t('errors.validation_error') : undefined}
          />

          <TextInput
            label={t('stock.note')}
            placeholder={t('stock.notePlaceholder')}
            maxLength={200}
            withAsterisk={reason === 'OTHER'}
            value={note}
            onChange={(e) => {
              setNote(e.currentTarget.value);
            }}
            error={tried && needsNote ? t('stock.noteRequired') : undefined}
          />

          <Group className={classes.change} justify="space-between" wrap="nowrap">
            <div>
              <Text size="sm" c={hs('text2')}>
                {t('stock.nowInStock')}
              </Text>
              <Text fw={700} className="hs-num">
                {digits(item.onHand)}
              </Text>
            </div>
            <IconArrowRight size={20} stroke={1.75} aria-hidden />
            <div className={classes.changeAfter}>
              <Text size="sm" c={hs('text2')}>
                {t('stock.afterChange')}
              </Text>
              <Text fw={700} className="hs-num" aria-live="polite">
                {item.onHand + delta}
              </Text>
            </div>
          </Group>

          {adjust.error && <ErrorAlert>{t(`errors.${adjust.error.code}`)}</ErrorAlert>}
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('stock.cancel')}
            </Button>
            <Button type="submit" loading={adjust.isPending}>
              {t('stock.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
