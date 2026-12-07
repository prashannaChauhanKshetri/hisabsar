import { Button, Modal, Skeleton, Stack, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { IconPrinter } from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';

import { useCashDayRetrieve } from '@/api/hisabsar';
import type { CashClosing, CashDay } from '@/api/model';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { usePrint } from '@/components/ui/use-print';
import { deviceDb } from '@/lib/offline/db';

import classes from './cash.module.css';
import { DayPaper } from './DayPaper';

type ClosedDay = CashDay & { closing: CashClosing };

interface DayDialogProps {
  dayId: string;
  /** Just closed: say so, and print it as the original rather than a copy. */
  justClosed?: boolean;
  onClose: () => void;
}

/** A closed day's summary, as it prints, with Print (plan §12.7.9: "printable day summary"). */
export function DayDialog({ dayId, justClosed = false, onClose }: DayDialogProps) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 36em)');
  const day = useCashDayRetrieve(dayId);
  const shop = useLiveQuery(() => deviceDb.shop());
  const closed = day.data?.closing ? (day.data as ClosedDay) : null;
  const { print, sheet } = usePrint<ClosedDay>((d) => (
    <DayPaper day={d} shop={shop} copy={!justClosed} />
  ));

  return (
    <Modal
      opened
      onClose={onClose}
      fullScreen={phone}
      title={justClosed ? t('cash.closedTitle') : t('cash.paperTitle')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <Stack gap="md">
        {justClosed && <Text size="sm">{t('cash.closedHelp')}</Text>}
        {day.isError && !day.data ? (
          <ErrorAlert>{t(`errors.${day.error.code}`)}</ErrorAlert>
        ) : closed ? (
          <>
            <Button
              data-autofocus
              leftSection={<IconPrinter size={18} stroke={1.75} />}
              onClick={() => void print(closed)}
            >
              {justClosed ? t('cash.print') : t('bills.printCopy')}
            </Button>
            <div className={classes.paper}>
              <DayPaper day={closed} shop={shop} copy={!justClosed} />
            </div>
          </>
        ) : (
          <Skeleton h="24rem" />
        )}
      </Stack>
      {sheet}
    </Modal>
  );
}
