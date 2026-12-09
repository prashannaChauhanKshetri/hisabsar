// The device's own database (IndexedDB through Dexie): what the counter needs to sell with no
// network (plan §3, §8.4). IndexedDB is per origin, and the origin is the shop's subdomain, so each
// shop on a device has its own database.

import { Dexie, type EntityTable } from 'dexie';

import type {
  CashStepInRequest,
  CustomerPushInRequest,
  SaleInRequest,
  Shop,
  SyncCategory,
  SyncCustomer,
  SyncOption,
  SyncProduct,
  SyncStock,
  SyncVariant,
} from '@/api/model';

/** The highest bill number used on this device for one register and fiscal year. */
export interface BillCounter {
  /** `${registerId}:${fiscalYearBs}` */
  key: string;
  registerId: string;
  fiscalYearBs: string;
  lastSeq: number;
}

/**
 * - `pending`: waiting to be sent;
 * - `refused`: the server said no; the bill stays here, marked "needs attention";
 * - `renumbered`: on the server, under a new number; the customer's paper has the old one.
 */
export type OutboxStatus = 'pending' | 'refused' | 'renumbered';

/** A bill made on this device, kept until the server confirms it. Never dropped silently. */
export interface OutboxBill {
  clientUuid: string;
  registerId: string;
  sale: SaleInRequest;
  status: OutboxStatus;
  refusedCode: string | null;
  /** Set when `renumbered`: the number the bill has now. */
  newBillNo?: string;
  /** When it was saved on the device (ISO); bills are pushed in this order. */
  createdAt: string;
}

/** A cash step taken on this device (1E, C2): kept until the server confirms it. */
export interface OutboxCashStep {
  clientUuid: string;
  registerId: string;
  step: CashStepInRequest;
  /** `refused`: the server said no (e.g. another device had opened the day); kept to be seen. */
  status: 'pending' | 'refused';
  refusedCode: string | null;
  createdAt: string;
}

/**
 * A customer added at this counter (2D), kept until the server confirms it. The device chose the
 * id, so a bill naming the customer can be saved (and sent) before the answer comes.
 */
export interface OutboxCustomer {
  id: string;
  registerId: string;
  customer: CustomerPushInRequest;
  /** `refused`: the server said no (e.g. a phone it cannot read); kept to be seen. */
  status: 'pending' | 'refused';
  refusedCode: string | null;
  createdAt: string;
}

/**
 * Credit paid back at this counter (2D, Q8): cash into its drawer, or QR into its QR check. Kept
 * until the server confirms it, so it works offline like a cash step.
 */
export interface OutboxPayment {
  clientUuid: string;
  customerId: string;
  registerId: string;
  amountNpr: number;
  method: 'CASH' | 'QR';
  /** On the device's clock (ISO). */
  receivedAt: string;
  note: string;
  /** `refused`: the server said no (e.g. more than is owed); kept to be seen. */
  status: 'pending' | 'refused';
  refusedCode: string | null;
  createdAt: string;
}

/** A cart put aside at the counter (Hold), kept on this device only (plan S6). */
export interface HeldCart {
  id: string;
  createdAt: string;
  /** The cart as the Sell screen keeps it; its shape belongs to the Sell screen. */
  cart: unknown;
}

/** Where the last pull stopped, and for which register (stock is per outlet). */
export interface PullState {
  registerId: string;
  cursor: string;
  pulledAt: string;
}

interface MetaRow {
  key: 'pull' | 'shop';
  value: PullState | Shop;
}

export class DeviceDb extends Dexie {
  categories!: EntityTable<SyncCategory, 'id'>;
  options!: EntityTable<SyncOption, 'id'>;
  products!: EntityTable<SyncProduct, 'id'>;
  variants!: EntityTable<SyncVariant, 'id'>;
  stock!: EntityTable<SyncStock, 'variantId'>;
  counters!: EntityTable<BillCounter, 'key'>;
  outbox!: EntityTable<OutboxBill, 'clientUuid'>;
  cashOutbox!: EntityTable<OutboxCashStep, 'clientUuid'>;
  customers!: EntityTable<SyncCustomer, 'id'>;
  customerOutbox!: EntityTable<OutboxCustomer, 'id'>;
  paymentOutbox!: EntityTable<OutboxPayment, 'clientUuid'>;
  holds!: EntityTable<HeldCart, 'id'>;
  meta!: EntityTable<MetaRow, 'key'>;

  constructor(name = 'hisabsar') {
    super(name);
    // Only indexed fields are listed; every other field is stored as is.
    this.version(1).stores({
      categories: 'id',
      options: 'id',
      products: 'id, code, categoryId',
      variants: 'id, productId, barcode',
      stock: 'variantId',
      counters: 'key',
      outbox: 'clientUuid, status, createdAt',
      holds: 'id, createdAt',
      meta: 'key',
    });
    this.version(2).stores({ cashOutbox: 'clientUuid, registerId, status, createdAt' });
    this.version(3).stores({ customers: 'id, phone', customerOutbox: 'id, status, createdAt' });
    this.version(4).stores({ paymentOutbox: 'clientUuid, registerId, status, createdAt' });
  }

  async pullState(): Promise<PullState | undefined> {
    return (await this.meta.get('pull'))?.value as PullState | undefined;
  }

  async shop(): Promise<Shop | undefined> {
    return (await this.meta.get('shop'))?.value as Shop | undefined;
  }
}

/** The one database of this browser tab. */
export const deviceDb = new DeviceDb();
