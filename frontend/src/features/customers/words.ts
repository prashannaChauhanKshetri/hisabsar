import { useTranslation } from 'react-i18next';

import type { CustomerLedgerEntry } from '@/api/model';

export interface EntryWords {
  /** "Credit", "Payment · Cash", "Return · FEM-R1-…-R01". */
  head: string;
  /** "Bill FEM-R1-…" or "from bill FEM-R1-…"; on screen a link to the bill. */
  bill: string | null;
}

/** One statement line in words, the same on screen and on paper. */
export function useEntryWords() {
  const { t } = useTranslation();
  return (entry: CustomerLedgerEntry): EntryWords => {
    const kind = t(`customers.kinds.${entry.kind}`);
    const number = entry.billNo ?? '';
    switch (entry.kind) {
      case 'CREDIT':
      case 'BILL_CANCELLED':
        return { head: kind, bill: number ? t('customers.billNo', { number }) : null };
      case 'RETURN':
        return {
          head: [kind, entry.returnNo].filter(Boolean).join(' · '),
          bill: number ? t('customers.fromBill', { number }) : null,
        };
      case 'PAYMENT':
        return {
          head: [kind, entry.method && t(`customers.methods.${entry.method}`)]
            .filter(Boolean)
            .join(' · '),
          bill: null,
        };
      case 'PAYMENT_REVERSED':
        return { head: kind, bill: null };
    }
  };
}

/** The line as one string, for paper. */
export function wordsText({ head, bill }: EntryWords): string {
  return bill ? `${head} · ${bill}` : head;
}
