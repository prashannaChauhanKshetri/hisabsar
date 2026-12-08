import type {
  CashPushRequest,
  CashPushResponse,
  Shop,
  SyncPull,
  SyncPushRequest,
  SyncPushResponse,
} from '@/api/model';

import { useSyncState } from '../sync-status';
import { raiseCounter } from './bill-numbers';
import { DeviceDb } from './db';
import { retryDelay, SyncEngine } from './engine';
import {
  acceptNewNumber,
  type NewSale,
  outboxCounts,
  saveSale,
  unsyncedQtyByVariant,
} from './outbox';
import { dismissCashStep, pushCash, saveCashStep } from './cash';
import { pullCatalog, pushOutbox } from './sync';

const SHOP: Shop = {
  name: 'Femina',
  legalName: '',
  panVatNo: '',
  phone: '',
  address: '',
  vatMode: 'none',
  vatRateBp: 1300,
  billPrefix: 'FEM',
  billPrefixLocked: false,
  billFooter: '',
  purchaseVatInCost: false,
  creditOverdueDays: 30,
  logoUrl: null,
};

// 3 December 2026 in Nepal: fiscal year 2083/84.
const DEC_2026 = new Date('2026-12-03T10:00:00+05:45');

function sale(overrides: Partial<NewSale> = {}): NewSale {
  return {
    registerId: 'r1',
    registerCode: 'R1',
    billPrefix: 'FEM',
    vatMode: 'none',
    vatRateBp: 1300,
    billDiscount: null,
    lines: [{ variantId: 'v-m', qty: 2, unitPriceNpr: 1500, discount: null }],
    payments: [{ method: 'CASH', amountNpr: 3000, tenderedNpr: 3000 }],
    billedAt: DEC_2026,
    ...overrides,
  };
}

function page(overrides: Partial<SyncPull> = {}): SyncPull {
  return {
    cursor: 'c1',
    hasMore: false,
    shop: SHOP,
    categories: [],
    options: [],
    products: [],
    variants: [],
    stock: [],
    customers: [],
    billSequences: [],
    ...overrides,
  };
}

let db: DeviceDb;
beforeEach(() => {
  db = new DeviceDb(`test-${crypto.randomUUID()}`); // a fresh database per test
});
afterEach(async () => {
  await db.delete();
});

describe('saving a bill on the device', () => {
  it('numbers bills per register and fiscal year and stores the totals', async () => {
    const first = await saveSale(db, sale());
    const second = await saveSale(db, sale());
    expect([first.sale.billNo, second.sale.billNo]).toEqual([
      'FEM-R1-8384-000001',
      'FEM-R1-8384-000002',
    ]);
    expect(first.sale.totals).toEqual({
      subtotalNpr: 3000,
      discountNpr: 0,
      vatNpr: 0,
      totalNpr: 3000,
    });
    expect(first.status).toBe('pending');
    expect(await db.outbox.count()).toBe(2);
  });

  it('starts again at 1 on Shrawan 1', async () => {
    await saveSale(db, sale());
    const nextYear = await saveSale(db, sale({ billedAt: new Date('2027-08-01T10:00:00+05:45') }));
    expect(nextYear.sale.billNo).toBe('FEM-R1-8485-000001');
  });

  it('refuses a bill whose payments do not add up, without using a number', async () => {
    await expect(
      saveSale(db, sale({ payments: [{ method: 'CASH', amountNpr: 2999, tenderedNpr: 3000 }] })),
    ).rejects.toMatchObject({ code: 'invalid_sale' });
    expect(await db.outbox.count()).toBe(0);
    expect((await saveSale(db, sale())).sale.seq).toBe(1);
  });

  it('never reuses a number the server has already seen', async () => {
    await raiseCounter(db, 'r1', '8384', 7);
    await raiseCounter(db, 'r1', '8384', 3); // an older answer never lowers it
    expect((await saveSale(db, sale())).sale.billNo).toBe('FEM-R1-8384-000008');
  });

  it('counts what was sold here and not yet confirmed, for the stock shown', async () => {
    await saveSale(db, sale());
    await saveSale(db, sale());
    expect(await unsyncedQtyByVariant(db)).toEqual(new Map([['v-m', 4]]));
  });
});

describe('pulling the catalog', () => {
  it('follows the pages, stores each with its cursor, and resumes from it', async () => {
    const asked: (string | undefined)[] = [];
    const pages = [
      page({
        cursor: 'c1',
        hasMore: true,
        stock: [{ variantId: 'v-m', onHand: 3 }],
        billSequences: [{ fiscalYearBs: '8384', lastSeq: 4 }],
      }),
      page({ cursor: 'c2', stock: [{ variantId: 'v-l', onHand: 1 }] }),
    ];
    await pullCatalog(
      db,
      ({ cursor }) => {
        asked.push(cursor);
        return Promise.resolve(pages[asked.length - 1] ?? page());
      },
      'r1',
    );
    expect(asked).toEqual([undefined, 'c1']);
    expect(await db.stock.count()).toBe(2);
    expect((await db.pullState())?.cursor).toBe('c2');
    expect((await db.shop())?.billPrefix).toBe('FEM');
    expect((await saveSale(db, sale())).sale.seq).toBe(5);

    await pullCatalog(db, ({ cursor }) => (asked.push(cursor), Promise.resolve(page())), 'r1');
    expect(asked.at(-1)).toBe('c2');
  });

  it('starts from scratch, without the old outlet stock, for another register', async () => {
    await pullCatalog(
      db,
      () => Promise.resolve(page({ stock: [{ variantId: 'v-m', onHand: 3 }] })),
      'r1',
    );
    const asked: (string | undefined)[] = [];
    await pullCatalog(db, ({ cursor }) => (asked.push(cursor), Promise.resolve(page())), 'r2');
    expect(asked).toEqual([undefined]);
    expect(await db.stock.count()).toBe(0);
  });
});

describe('pushing bills', () => {
  function answer(statuses: Record<string, 'saved' | 'duplicate' | 'refused'>) {
    const sent: SyncPushRequest[] = [];
    const push = (body: SyncPushRequest): Promise<SyncPushResponse> => {
      sent.push(body);
      return Promise.resolve({
        customers: [],
        results: body.sales.map((s) => {
          const status = statuses[s.billNo] ?? 'saved';
          return {
            clientUuid: s.clientUuid,
            status,
            code: status === 'refused' ? 'totals_mismatch' : null,
          };
        }),
      });
    };
    return { push, sent };
  }

  it('sends bills oldest first; confirmed ones leave, refused ones stay with the reason', async () => {
    await saveSale(db, sale({ billedAt: new Date(DEC_2026.getTime() + 1000) }));
    await saveSale(db, sale({ billedAt: DEC_2026 })); // made second, but earlier on the clock
    await saveSale(db, sale({ billedAt: new Date(DEC_2026.getTime() + 2000) }));
    const { push, sent } = answer({
      'FEM-R1-8384-000003': 'refused',
      'FEM-R1-8384-000002': 'duplicate',
    });

    expect(await pushOutbox(db, push)).toEqual({ sent: 2, refused: 1, customersChanged: false });
    expect(sent[0]?.sales.map((s) => s.billNo)).toEqual([
      'FEM-R1-8384-000002',
      'FEM-R1-8384-000001',
      'FEM-R1-8384-000003',
    ]);
    const [kept] = await db.outbox.toArray();
    expect(kept).toMatchObject({ status: 'refused', refusedCode: 'totals_mismatch' });
    // A refused bill is not sent again until someone deals with it.
    expect(await pushOutbox(db, push)).toEqual({ sent: 0, refused: 0, customersChanged: false });
  });

  it('keeps every bill when the network fails', async () => {
    await saveSale(db, sale());
    await expect(pushOutbox(db, () => Promise.reject(new Error('offline')))).rejects.toThrow();
    expect(await db.outbox.where('status').equals('pending').count()).toBe(1);
  });
});

describe('a bill that got a new number', () => {
  it('stays until someone has seen it, and its new number is never used again here', async () => {
    const bill = await saveSale(db, sale());
    await pushOutbox(db, ({ sales }) =>
      Promise.resolve({
        customers: [],
        results: sales.map((s) => ({
          clientUuid: s.clientUuid,
          status: 'saved',
          billNo: 'FEM-R1-8384-000009',
          code: null,
        })),
      }),
    );
    expect(await db.outbox.get(bill.clientUuid)).toMatchObject({
      status: 'renumbered',
      newBillNo: 'FEM-R1-8384-000009',
    });
    expect(await outboxCounts(db)).toEqual({ pending: 0, attention: 1 });
    expect(await unsyncedQtyByVariant(db)).toEqual(new Map()); // the server counted its stock
    expect((await saveSale(db, sale())).sale.seq).toBe(10);

    await acceptNewNumber(db, bill.clientUuid);
    expect(await outboxCounts(db)).toEqual({ pending: 1, attention: 0 });
  });
});

describe('the sync engine', () => {
  it('waits longer after each failure, up to five minutes', () => {
    expect([1, 2, 3, 4].map(retryDelay)).toEqual([2_000, 4_000, 8_000, 16_000]);
    expect(retryDelay(20)).toBe(300_000);
  });

  it('pushes a new bill at once and shows the badge what is waiting', async () => {
    let online = false;
    const pushed: string[] = [];
    const engine = new SyncEngine({
      db,
      registerId: 'r1',
      isOnline: () => online,
      pull: () => Promise.resolve(page()),
      receive: () => Promise.resolve({ saved: true }),
      pushCash: (body) => {
        pushed.push(...body.steps.map((s) => s.kind));
        return Promise.resolve(answer(body));
      },
      push: (body) => {
        pushed.push(...body.sales.map((s) => s.billNo));
        return Promise.resolve({
          customers: [],
          results: body.sales.map((s) => ({
            clientUuid: s.clientUuid,
            status: 'saved',
            code: null,
          })),
        });
      },
    });
    engine.start();
    try {
      await saveSale(db, sale());
      await saveCashStep(db, { registerId: 'r1', kind: 'OPEN', amountNpr: 2000 });
      await engine.pushNow();
      expect(pushed).toEqual([]); // offline: kept on the device
      expect(useSyncState.getState().pending).toBe(1);

      online = true;
      await engine.pushNow();
      // The bill first, then the cash step.
      expect(pushed).toEqual(['FEM-R1-8384-000001', 'OPEN']);
      expect(await db.cashOutbox.count()).toBe(0);
      expect(useSyncState.getState()).toMatchObject({ pending: 0, failed: false });
    } finally {
      engine.stop();
    }
  });
});

function answer(body: CashPushRequest, refuse: string[] = []): CashPushResponse {
  return {
    results: body.steps.map((s) =>
      refuse.includes(s.kind)
        ? { clientUuid: s.clientUuid, status: 'refused', code: 'day_already_open' }
        : { clientUuid: s.clientUuid, status: 'saved', code: null },
    ),
  };
}

describe('cash steps', () => {
  it('a step names its day; opening a day names itself', async () => {
    const open = await saveCashStep(db, { registerId: 'r1', kind: 'OPEN', amountNpr: 500 });
    expect(open.step.dayUuid).toBe(open.clientUuid);
    const tea = await saveCashStep(db, {
      registerId: 'r1',
      kind: 'EXPENSE',
      dayUuid: open.clientUuid,
      amountNpr: 60,
      note: '  Tea ',
    });
    expect(tea.step).toMatchObject({ dayUuid: open.clientUuid, note: 'Tea', amountNpr: 60 });
  });

  it('leaves the device once sent; a refused step stays until someone removes it', async () => {
    await saveCashStep(db, { registerId: 'r1', kind: 'OPEN', amountNpr: 500 });
    await expect(pushCash(db, () => Promise.reject(new Error('offline')))).rejects.toThrow();
    expect(await db.cashOutbox.count()).toBe(1);

    await pushCash(db, (body) => Promise.resolve(answer(body, ['OPEN'])));
    const [refused] = await db.cashOutbox.toArray();
    expect(refused).toMatchObject({ status: 'refused', refusedCode: 'day_already_open' });

    await dismissCashStep(db, refused?.clientUuid ?? '');
    expect(await db.cashOutbox.count()).toBe(0);
  });
});
