import { Skeleton } from '@mantine/core';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { usePurchasesDetail } from '@/api/hisabsar';
import type { PurchaseDetail } from '@/api/model';
import { hasPermission, useSession } from '@/features/auth/session';
import { LabelsScreen } from '@/features/labels/LabelsScreen';
import { MAX_QTY, type QueueLine } from '@/features/labels/queue';

export const Route = createFileRoute('/_authed/_app/labels')({
  validateSearch: (search: Record<string, unknown>): { purchase?: string } =>
    typeof search.purchase === 'string' ? { purchase: search.purchase } : {},
  component: LabelsRoute,
});

function LabelsRoute() {
  const { purchase } = Route.useSearch();
  const session = useSession();
  const shopName = session.tenant.name;
  const canBuy = hasPermission(session, 'purchases.create');
  if (purchase && canBuy) return <FromPurchase id={purchase} shopName={shopName} />;
  return <LabelsScreen shopName={shopName} />;
}

/** Print labels from a purchase (2C): one label per piece that arrived. */
function FromPurchase({ id, shopName }: { id: string; shopName: string }) {
  const { t } = useTranslation();
  const bought = usePurchasesDetail(id);
  if (bought.isPending) return <Skeleton h="24rem" radius="lg" aria-busy />;
  if (bought.isError) return <LabelsScreen shopName={shopName} />;
  const from = t('purchases.billOf', {
    number: bought.data.refNo,
    supplier: bought.data.supplierName,
  });
  return <LabelsScreen shopName={shopName} start={{ lines: queueOf(bought.data), from }} />;
}

function queueOf(purchase: PurchaseDetail): QueueLine[] {
  return purchase.lines.map((line) => ({
    item: {
      variantId: line.variantId,
      barcode: line.barcode,
      name: line.name,
      code: line.code,
      size: line.size,
      colour: line.colour,
      priceNpr: line.priceNpr,
    },
    qty: Math.min(line.qty, MAX_QTY),
  }));
}
