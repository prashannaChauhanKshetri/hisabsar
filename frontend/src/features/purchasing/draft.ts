// A purchase being entered: the supplier's bill copied line by line, kept on the device until it
// is saved (a reload or a dropped connection loses nothing). Plain functions do the sums, so the
// rules are tested apart from the screen; the server adds everything up again on save.

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { StockItem, SupplierPaymentMethod } from '@/api/model';
import { halfUp } from '@/lib/bill-maths';

/** Most pieces of one item on one bill, and most items on one bill (as the server allows). */
export const MAX_QTY = 10_000;
export const MAX_LINES = 500;
export const MAX_UNIT_COST = 10_000_000;

export interface DraftLine {
  variantId: string;
  name: string;
  nameNe: string;
  code: string;
  size: string;
  colour: string;
  qty: number;
  /** As on the supplier's bill, before VAT; null until typed. */
  unitCostNpr: number | null;
  /** The item's cost before this purchase, to show what changes. */
  lastCostNpr: number | null;
}

/** Paid now: everything, part of it, or nothing (on credit). */
export type Paid = 'all' | 'part' | 'none';

export interface PurchaseDraft {
  clientUuid: string;
  supplierId: string | null;
  refNo: string;
  /** The date on the supplier's bill, as the API takes it. */
  billedOn: string | null;
  withVat: boolean;
  lines: DraftLine[];
  paid: Paid;
  /** Only for a part payment. */
  partNpr: number | null;
  paidBy: SupplierPaymentMethod;
  note: string;
}

export function emptyDraft(): PurchaseDraft {
  return {
    clientUuid: crypto.randomUUID(),
    supplierId: null,
    refNo: '',
    billedOn: null,
    withVat: false,
    lines: [],
    paid: 'all',
    partNpr: null,
    paidBy: 'CASH',
    note: '',
  };
}

/** One more piece of a scanned item; a new item goes on top, with its last cost filled in. */
export function addOne(lines: DraftLine[], item: StockItem): DraftLine[] {
  const found = lines.find((l) => l.variantId === item.variantId);
  if (found) {
    const more = { ...found, qty: Math.min(found.qty + 1, MAX_QTY) };
    return [more, ...lines.filter((l) => l !== found)];
  }
  if (lines.length >= MAX_LINES) return lines;
  const line: DraftLine = {
    variantId: item.variantId,
    name: item.name,
    nameNe: item.nameNe,
    code: item.code,
    size: item.size,
    colour: item.colour,
    qty: 1,
    unitCostNpr: item.costNpr ?? null,
    lastCostNpr: item.costNpr ?? null,
  };
  return [line, ...lines];
}

export function lineTotal(line: Pick<DraftLine, 'qty' | 'unitCostNpr'>): number {
  return line.qty * (line.unitCostNpr ?? 0);
}

/** VAT on one line, rounded half up per line (the money rule), as the server works it out. */
export function lineVat(total: number, rateBp: number): number {
  return halfUp(total * rateBp, 10_000);
}

export interface PurchaseTotals {
  pieces: number;
  subtotalNpr: number;
  vatNpr: number;
  totalNpr: number;
}

/** `rateBp` 0 when the supplier's bill shows no VAT. */
export function totals(lines: DraftLine[], rateBp: number): PurchaseTotals {
  const subtotalNpr = lines.reduce((n, l) => n + lineTotal(l), 0);
  const vatNpr = lines.reduce((n, l) => n + lineVat(lineTotal(l), rateBp), 0);
  return {
    pieces: lines.reduce((n, l) => n + l.qty, 0),
    subtotalNpr,
    vatNpr,
    totalNpr: subtotalNpr + vatNpr,
  };
}

/** The item's cost after saving: the bill's rate, plus its VAT only if the shop counts it (Q5). */
export function costAfter(unitCostNpr: number, rateBp: number, vatInCost: boolean): number {
  return vatInCost ? unitCostNpr + halfUp(unitCostNpr * rateBp, 10_000) : unitCostNpr;
}

/** What is paid now, from the choice; a part payment never more than the total. */
export function paidNow(draft: Pick<PurchaseDraft, 'paid' | 'partNpr'>, totalNpr: number): number {
  if (draft.paid === 'all') return totalNpr;
  if (draft.paid === 'none') return 0;
  return Math.min(draft.partNpr ?? 0, totalNpr);
}

export type Missing = 'supplier' | 'refNo' | 'billedOn' | 'lines' | 'cost' | 'part';

/** What still stops the purchase from being saved, in the order the form asks for it. */
export function missing(draft: PurchaseDraft, totalNpr: number): Missing[] {
  const gaps: Missing[] = [];
  if (!draft.supplierId) gaps.push('supplier');
  if (!draft.refNo.trim()) gaps.push('refNo');
  if (!draft.billedOn) gaps.push('billedOn');
  if (draft.lines.length === 0) gaps.push('lines');
  if (draft.lines.some((l) => l.unitCostNpr == null)) gaps.push('cost');
  if (draft.paid === 'part' && !(draft.partNpr && draft.partNpr > 0 && draft.partNpr < totalNpr)) {
    gaps.push('part');
  }
  return gaps;
}

interface DraftStore extends PurchaseDraft {
  set: (changes: Partial<Omit<PurchaseDraft, 'clientUuid' | 'lines'>>) => void;
  addOne: (item: StockItem) => void;
  setLine: (variantId: string, changes: Partial<Pick<DraftLine, 'qty' | 'unitCostNpr'>>) => void;
  remove: (variantId: string) => void;
  /** After saving, or Start over: a new, empty purchase with a new id. */
  clear: () => void;
}

export const usePurchaseDraft = create<DraftStore>()(
  persist(
    (set) => ({
      ...emptyDraft(),
      set: (changes) => {
        set(changes);
      },
      addOne: (item) => {
        set((s) => ({ lines: addOne(s.lines, item) }));
      },
      setLine: (variantId, changes) => {
        set((s) => ({
          lines: s.lines.map((l) => (l.variantId === variantId ? { ...l, ...changes } : l)),
        }));
      },
      remove: (variantId) => {
        set((s) => ({ lines: s.lines.filter((l) => l.variantId !== variantId) }));
      },
      clear: () => {
        set(emptyDraft());
      },
    }),
    { name: 'hs-purchase-draft', version: 1 },
  ),
);
