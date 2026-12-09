import { Button, Group, Modal, Select, Stack, TextInput } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { CashMovementKind, WhatForEnum } from '@/api/model';
import { MoneyInput } from '@/components/ui/MoneyInput';

import { WHAT_FOR } from './expenses';

interface MoveCashDialogProps {
  kind: CashMovementKind;
  onSave: (amountNpr: number, note: string, whatFor: WhatForEnum | '') => void;
  onClose: () => void;
}

/** Cash in, cash out or an expense: how much, and a note. An expense may be grouped (Q18). */
export function MoveCashDialog({ kind, onSave, onClose }: MoveCashDialogProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 36em)');
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [whatFor, setWhatFor] = useState<WhatForEnum | null>(null);
  const ready = amount !== null && amount > 0 && note.trim() !== '';

  return (
    <Modal
      opened
      onClose={onClose}
      fullScreen={phone}
      title={t(`cash.${kind}`)}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onSave(amount, note.trim(), whatFor ?? '');
        }}
      >
        <Stack gap="md">
          <MoneyInput
            data-autofocus
            required
            label={t('cash.amount')}
            value={amount}
            onChange={setAmount}
          />
          {kind === 'EXPENSE' && (
            <Select
              clearable
              label={t('cash.whatFor')}
              placeholder={t('cash.whatForNone')}
              data={WHAT_FOR.map((value) => ({ value, label: t(`cash.whatFor_${value}`) }))}
              value={whatFor}
              onChange={(value) => {
                setWhatFor(WHAT_FOR.find((w) => w === value) ?? null);
              }}
            />
          )}
          <TextInput
            required
            label={t('cash.note')}
            description={t(`cash.noteHelp_${kind}`)}
            maxLength={200}
            value={note}
            onChange={(e) => {
              setNote(e.currentTarget.value);
            }}
          />
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('products.cancel')}
            </Button>
            <Button type="submit" disabled={!ready}>
              {t('cash.save')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
