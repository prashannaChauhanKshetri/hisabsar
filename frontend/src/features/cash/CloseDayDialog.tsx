import {
  Button,
  Group,
  Kbd,
  Modal,
  NumberInput,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { type KeyboardEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCashClose } from '@/api/hisabsar';
import type { CashDay } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import classes from './cash.module.css';
import {
  countedNpr,
  type Difference,
  differenceOf,
  NO_NOTES,
  type NoteCounts,
  NOTES,
} from './count';

interface CloseDayDialogProps {
  /** The open day, as the server counts it now. */
  day: CashDay;
  onClose: () => void;
  onClosed: (day: CashDay) => void;
  /** Bills arrived while counting: fetch the day's figures again. */
  onStale: () => void;
}

/** Close the day (1E.2): count the notes, check QR against the merchant app, explain differences. */
export function CloseDayDialog({ day, onClose, onClosed, onStale }: CloseDayDialogProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 36em)');
  const touch = useTouchMode();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const npr = (amount: number) => formatNpr(amount, { nepaliDigits });
  const [notes, setNotes] = useState<NoteCounts>(NO_NOTES);
  const [coins, setCoins] = useState<number | null>(null);
  const [qr, setQr] = useState<number | null>(null);
  const [cashReason, setCashReason] = useState('');
  const [qrReason, setQrReason] = useState('');
  const close = useCashClose();

  const s = day.summary;
  const counted = countedNpr(notes, coins);
  // Nothing typed yet is not "short by everything": the difference shows once counting starts.
  // An empty drawer is counted by typing 0 anywhere.
  const started = coins !== null || NOTES.some((note) => notes[note] !== null);
  const cash = started ? differenceOf(counted, s.expectedCashNpr) : null;
  const qrCheck = qr === null ? null : differenceOf(qr, s.qrNpr);
  const explained = (d: Difference | null, reason: string) =>
    d !== null && (d.kind === 'match' || reason.trim() !== '');
  const ready =
    explained(cash, cashReason) && explained(qrCheck, qrReason) && qr !== null && !close.isPending;

  const submit = () => {
    if (!ready) return;
    close.mutate(
      {
        dayId: day.id,
        data: {
          notes: NOTES.map((note) => ({ noteNpr: note, count: notes[note] ?? 0 })),
          coinsNpr: coins ?? 0,
          qrMerchantNpr: qr,
          expectedCashNpr: s.expectedCashNpr,
          qrNpr: s.qrNpr,
          cashReason: cash?.kind === 'match' ? '' : cashReason.trim(),
          qrReason: qrCheck?.kind === 'match' ? '' : qrReason.trim(),
        },
      },
      {
        onSuccess: onClosed,
        onError: (error) => {
          if (error.code === 'day_changed') onStale();
        },
      },
    );
  };

  // Enter moves to the next field, as when counting on paper; only the button (or Ctrl+Enter)
  // closes the day, so a stray Enter cannot.
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      submit();
      return;
    }
    const fields = [...(e.currentTarget.form?.querySelectorAll('input:not(:disabled)') ?? [])];
    (fields[fields.indexOf(e.currentTarget) + 1] as HTMLInputElement | undefined)?.focus();
  };

  return (
    <Modal
      opened
      onClose={onClose}
      fullScreen={phone}
      size="xl"
      title={t('cash.closeTitle')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Stack gap="lg">
          <div className={classes.closeGrid}>
            <section aria-labelledby="count-cash">
              <Title id="count-cash" order={3} size="h5" mb="xs">
                {t('cash.countTitle')}
              </Title>
              <div className={classes.noteRows}>
                {NOTES.map((note, i) => (
                  <div key={note} className={classes.noteRow}>
                    <Text component="label" htmlFor={`note-${String(note)}`} size="sm" fw={600}>
                      {npr(note)}
                    </Text>
                    <NumberInput
                      id={`note-${String(note)}`}
                      data-autofocus={i === 0 || undefined}
                      aria-label={t('cash.notesOf', { note: npr(note) })}
                      size={touch ? 'md' : 'sm'}
                      allowDecimal={false}
                      allowNegative={false}
                      min={0}
                      max={100_000}
                      clampBehavior="strict"
                      hideControls
                      inputMode="numeric"
                      onKeyDown={onKeyDown}
                      placeholder="0"
                      className="hs-num"
                      value={notes[note] ?? ''}
                      onChange={(v) => {
                        setNotes((n) => ({ ...n, [note]: typeof v === 'number' ? v : null }));
                      }}
                    />
                    <Text size="sm" className="hs-num" ta="end">
                      {npr(note * (notes[note] ?? 0))}
                    </Text>
                  </div>
                ))}
                <div className={classes.noteRow}>
                  <Text component="label" htmlFor="coins" size="sm" fw={600}>
                    {t('cash.coins')}
                  </Text>
                  <MoneyInput
                    id="coins"
                    onKeyDown={onKeyDown}
                    size={touch ? 'md' : 'sm'}
                    placeholder="NPR 0"
                    value={coins}
                    onChange={setCoins}
                  />
                  <span />
                </div>
              </div>
              <dl className={classes.rows}>
                <div>
                  <dt>{t('cash.counted')}</dt>
                  <dd className="hs-num">{npr(counted)}</dd>
                </div>
                <div>
                  <dt>{t('cash.expected')}</dt>
                  <dd className="hs-num">{npr(s.expectedCashNpr)}</dd>
                </div>
              </dl>
              {cash && <DifferenceText difference={cash} />}
              {cash && cash.kind !== 'match' && (
                <TextInput
                  mt="sm"
                  required
                  label={t('cash.cashReason')}
                  onKeyDown={onKeyDown}
                  description={t('cash.reasonHelp')}
                  maxLength={200}
                  value={cashReason}
                  onChange={(e) => {
                    setCashReason(e.currentTarget.value);
                  }}
                />
              )}
            </section>

            <section aria-labelledby="check-qr">
              <Title id="check-qr" order={3} size="h5" mb="xs">
                {t('cash.qrTitle')}
              </Title>
              <dl className={classes.rows}>
                <div>
                  <dt>{t('cash.qrInHisabsar')}</dt>
                  <dd className="hs-num">{npr(s.qrNpr)}</dd>
                </div>
              </dl>
              <MoneyInput
                mt="sm"
                required
                size={touch ? 'md' : 'sm'}
                label={t('cash.qrMerchant')}
                onKeyDown={onKeyDown}
                description={t('cash.qrMerchantHelp')}
                value={qr}
                onChange={setQr}
              />
              {qrCheck && <DifferenceText difference={qrCheck} />}
              {qrCheck && qrCheck.kind !== 'match' && (
                <TextInput
                  mt="sm"
                  required
                  label={t('cash.qrReason')}
                  onKeyDown={onKeyDown}
                  description={t('cash.reasonHelp')}
                  maxLength={200}
                  value={qrReason}
                  onChange={(e) => {
                    setQrReason(e.currentTarget.value);
                  }}
                />
              )}
            </section>
          </div>

          {close.error && <ErrorAlert>{t(`errors.${close.error.code}`)}</ErrorAlert>}

          <Group justify="space-between" gap="sm" align="center">
            <Text size="sm" c={hs('text2')} className={classes.final}>
              {t('cash.closeFinal')}
            </Text>
            <Group gap="sm" wrap="nowrap">
              <Button variant="default" onClick={onClose}>
                {t('products.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={!ready}
                loading={close.isPending}
                rightSection={touch ? null : <Kbd size="xs">Ctrl ↵</Kbd>}
              >
                {t('cash.closeTitle')}
              </Button>
            </Group>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

/** Short, over or matching, in words and colour (colour is never the only sign). */
function DifferenceText({ difference }: { difference: Difference }) {
  const { t } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  if (difference.kind === 'match') {
    return (
      <Text size="sm" fw={600} mt="xs" c={hs('successText')} role="status">
        {t('cash.matches')}
      </Text>
    );
  }
  return (
    <Text
      size="sm"
      fw={600}
      mt="xs"
      c={hs(difference.kind === 'short' ? 'dangerText' : 'warningText')}
      role="status"
    >
      {t(`cash.${difference.kind}`, {
        amount: formatNpr(difference.amountNpr, { nepaliDigits }),
      })}
    </Text>
  );
}
