import { Center, Drawer, Loader, VisuallyHidden } from '@mantine/core';
import { useHotkeys, useMediaQuery } from '@mantine/hooks';
import { IconCloudDownload, IconDeviceDesktop, IconLock } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { SyncProduct, SyncVariant } from '@/api/model';
import { useTouchMode } from '@/app/touch-mode';
import { EmptyState } from '@/components/ui/EmptyState';
import { RouterButton } from '@/components/ui/RouterLinks';
import { CustomerPicker } from '@/components/ui/CustomerPicker';
import { useBillPrint } from '@/components/ui/use-bill-print';
import { BillMathsError, computeBill } from '@/lib/bill-maths';
import { type DeviceRegister, useDevice } from '@/lib/device';
import { useExchange } from '@/lib/exchange';
import { localName } from '@/lib/local-name';
import { formatNpr } from '@/lib/money';
import { deviceDb } from '@/lib/offline/db';
import { usePreferences } from '@/lib/preferences';

import { itemCount, useCart } from './cart-store';
import { type BillState, CartPanel } from './CartPanel';
import { CatalogPanel } from './CatalogPanel';
import { CheckoutPanel, type CompletedSale } from './CheckoutPanel';
import { CustomerChip } from './CustomerChip';
import { DayReminder } from './DayReminder';
import { ExchangeBanner } from './ExchangeBanner';
import { holdCart, pruneHolds, recallCart, useHeldCarts } from './holds';
import { PhoneCartBar } from './PhoneCartBar';
import { printedBill } from './printed-bill';
import { useRecent } from './recent';
import { SaleDone } from './SaleDone';
import classes from './sell.module.css';
import { type SellCatalog, useSellCatalog } from './use-sell-catalog';

/** What the person at the counter may do beyond selling (2D). */
export interface SellPermissions {
  /** Put part or all of a bill on credit (sales.credit). */
  canGiveCredit: boolean;
  /** Add a customer at the counter (customers.manage). */
  canAddCustomers: boolean;
  /** Offered "Add a product" when a search finds nothing (catalog.edit). */
  canAddProducts: boolean;
}

interface SellScreenProps extends SellPermissions {
  canSell: boolean;
}

/** The Sell screen (plan §12.7.1): checks it can sell here, then shows the counter. */
export function SellScreen({ canSell, ...permissions }: SellScreenProps) {
  const { t } = useTranslation();
  const register = useDevice((s) => s.register);
  const catalog = useSellCatalog();

  if (!canSell)
    return (
      <EmptyState
        icon={IconLock}
        title={t('sell.notAllowedTitle')}
        description={t('sell.notAllowedBody')}
      />
    );
  if (!register)
    return (
      <EmptyState
        icon={IconDeviceDesktop}
        title={t('sell.noRegisterTitle')}
        description={t('sell.noRegisterBody')}
        action={
          <RouterButton to="/settings" search={{ section: 'device' }}>
            {t('sell.noRegisterAction')}
          </RouterButton>
        }
      />
    );
  if (catalog === undefined)
    return (
      <Center h="50vh">
        <Loader color="teal" />
      </Center>
    );
  if (catalog === null)
    return (
      <EmptyState
        icon={IconCloudDownload}
        title={t('sell.waitingTitle')}
        description={t('sell.waitingBody')}
      />
    );
  return <Counter catalog={catalog} register={register} permissions={permissions} />;
}

function billOf(
  lines: ReturnType<typeof useCart.getState>['lines'],
  billDiscount: ReturnType<typeof useCart.getState>['billDiscount'],
  catalog: SellCatalog,
): BillState {
  if (lines.length === 0) return { amounts: null, problem: null };
  try {
    const amounts = computeBill(lines, {
      billDiscount,
      vatMode: catalog.shop.vatMode,
      vatRateBp: catalog.shop.vatRateBp,
    });
    return { amounts, problem: null };
  } catch (error) {
    if (error instanceof BillMathsError) return { amounts: null, problem: error.code };
    throw error;
  }
}

interface CounterProps {
  catalog: SellCatalog;
  register: DeviceRegister;
  permissions: SellPermissions;
}

function Counter({ catalog, register, permissions }: CounterProps) {
  const { t, i18n } = useTranslation();
  const touch = useTouchMode();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  // Cart beside the catalog from tablets up; on a phone, a bar that opens it (plan §3a).
  const wide = useMediaQuery('(min-width: 48em)', true, { getInitialValueInEffect: false });
  const lines = useCart((s) => s.lines);
  const billDiscount = useCart((s) => s.billDiscount);
  const customer = useCart((s) => s.customer);
  const setCustomer = useCart((s) => s.setCustomer);
  const [picking, setPicking] = useState(false);
  const lastAdded = useCart((s) => s.lastAdded);
  const add = useCart((s) => s.add);
  const load = useCart((s) => s.load);
  const clear = useCart((s) => s.clear);
  const held = useHeldCarts();
  const soldRecently = useRecent((s) => s.sold);
  const searchRef = useRef<HTMLInputElement>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const autoPrint = useDevice((s) => s.autoPrint);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [done, setDone] = useState<CompletedSale | null>(null);
  const [saleCount, setSaleCount] = useState(0);
  const { print, sheet } = useBillPrint(catalog.shop);
  const exchange = useExchange((s) => s.exchange);
  const clearExchange = useExchange((s) => s.clear);

  const bill = useMemo(() => billOf(lines, billDiscount, catalog), [lines, billDiscount, catalog]);
  const count = itemCount(lines);

  useEffect(() => {
    void pruneHolds(deviceDb);
  }, []);

  const addToCart = (variant: SyncVariant, product: SyncProduct) => {
    add({
      variantId: variant.id,
      productId: product.id,
      name: product.name,
      nameNe: product.nameNe,
      code: product.code,
      size: variant.size,
      colour: variant.colour,
      thumbUrl: product.thumbUrl,
      unitPriceNpr: variant.priceNpr,
    });
    // Screen readers hear what the eye sees in the cart: "Added Kurtha, M, Black. 3 items, NPR 4,450."
    const cart = useCart.getState();
    const after = billOf(cart.lines, cart.billDiscount, catalog);
    setAnnouncement(
      t('sell.added', {
        name: localName(product, i18n.language),
        size: variant.size,
        colour: variant.colour,
        items: t('sell.items', { count: itemCount(cart.lines) }),
        total: after.amounts ? formatNpr(after.amounts.totalNpr, { nepaliDigits }) : '',
      }),
    );
  };

  const hold = () => {
    if (lines.length === 0) return;
    void holdCart(deviceDb, { lines, billDiscount, customer }).then(() => {
      clear();
      setAnnouncement(t('sell.heldSaved'));
    });
  };

  const recall = (id: string) => {
    void recallCart(deviceDb, id, { lines, billDiscount, customer }).then((cart) => {
      if (!cart) return;
      load(cart.lines, cart.billDiscount, cart.customer);
      setAnnouncement(t('sell.recalled'));
    });
  };

  const pay = () => {
    if (!bill.amounts) return;
    setCartOpen(false);
    setCheckoutOpen(true);
  };

  const completed = (sale: CompletedSale) => {
    setDone(sale);
    soldRecently(sale.lines.map((l) => l.productId));
    clear();
    clearExchange();
    if (autoPrint) void print(printedBill(sale));
  };

  const backToCart = () => {
    setCheckoutOpen(false);
    if (!touch) searchRef.current?.focus();
  };

  const newSale = () => {
    setDone(null);
    setCheckoutOpen(false);
    // A fresh catalog for the next customer: no search or category left over, search focused.
    setSaleCount((n) => n + 1);
  };

  // + and − (also on the number pad): one more or one less of the line last added (rule 2). They
  // work from the empty search box, where the cursor waits after a scan, but never type into a field.
  const step = useCart((s) => s.step);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '+' && event.key !== '-') return;
      if (event.ctrlKey || event.metaKey || event.altKey || checkoutOpen || done) return;
      const target = event.target as HTMLElement;
      const inField = target.closest('input, textarea, select, [contenteditable="true"]');
      if (inField && !(target === searchRef.current && searchRef.current.value === '')) return;
      if (target.closest('[role="dialog"]')) return;
      event.preventDefault();
      step(event.key === '+' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [checkoutOpen, done, step]);

  useHotkeys(
    [
      ['F2', () => searchRef.current?.focus()],
      ['F4', pay],
      [
        'F6',
        () => {
          if (!done) setPicking(true);
        },
      ],
      [
        'F8',
        () => {
          if (!checkoutOpen) hold();
        },
      ],
    ],
    // Function keys work from inside the search box too: that is where the cursor usually is.
    [],
  );

  const banner = (
    <>
      <DayReminder registerId={register.id} touch={touch} />
      {exchange && <ExchangeBanner exchange={exchange} touch={touch} onCancel={clearExchange} />}
    </>
  );

  const cartPanel = (
    <CartPanel
      top={banner}
      customer={
        <CustomerChip
          customer={customer}
          touch={touch}
          onPick={() => {
            setPicking(true);
          }}
          onRemove={() => {
            setCustomer(null);
          }}
        />
      }
      bill={bill}
      vat={{ mode: catalog.shop.vatMode, rateBp: catalog.shop.vatRateBp }}
      onHand={catalog.onHand}
      held={held}
      onHold={hold}
      onRecall={recall}
      onPay={pay}
      touch={touch}
      {...(wide
        ? {}
        : {
            onClose: () => {
              setCartOpen(false);
            },
          })}
    />
  );

  return (
    <div className={classes.counter}>
      {wide && cartPanel}
      <CatalogPanel
        key={saleCount}
        catalog={catalog}
        onAdd={addToCart}
        searchRef={searchRef}
        touch={touch}
        canAddProducts={permissions.canAddProducts}
        top={wide ? null : banner}
        className={!wide && lines.length > 0 ? classes.catalogWithBar : undefined}
      />
      {!wide && lines.length > 0 && (
        <PhoneCartBar
          count={count}
          totalNpr={bill.amounts?.totalNpr ?? null}
          pulseAt={lastAdded?.at ?? null}
          onOpen={() => {
            setCartOpen(true);
          }}
        />
      )}
      {!wide && (
        <Drawer.Root
          opened={cartOpen}
          onClose={() => {
            setCartOpen(false);
          }}
          position="bottom"
          size="100%"
        >
          <Drawer.Overlay />
          <Drawer.Content aria-label={t('sell.cart')}>
            <Drawer.Body p={0} h="100%">
              {cartPanel}
            </Drawer.Body>
          </Drawer.Content>
        </Drawer.Root>
      )}
      <Drawer.Root
        opened={checkoutOpen}
        // Esc or a tap outside: back to the cart with nothing lost, or after a sale, the next one.
        onClose={done ? newSale : backToCart}
        position="left"
        // Focus goes to the search box (where the next scan lands), not back to Pay.
        returnFocus={false}
        size={wide ? '40%' : '100%'}
      >
        <Drawer.Overlay />
        <Drawer.Content aria-label={t('checkout.title')}>
          <Drawer.Body p={0} h="100%">
            {done ? (
              <SaleDone
                sale={done}
                shop={catalog.shop}
                onPrint={() => {
                  void print(printedBill(done));
                }}
                onNewSale={newSale}
              />
            ) : (
              bill.amounts && (
                <CheckoutPanel
                  amounts={bill.amounts}
                  lines={lines}
                  billDiscount={billDiscount}
                  shop={catalog.shop}
                  register={register}
                  exchange={exchange}
                  customer={customer}
                  canGiveCredit={permissions.canGiveCredit}
                  onChooseCustomer={() => {
                    setPicking(true);
                  }}
                  touch={touch}
                  onBack={backToCart}
                  onCompleted={completed}
                />
              )
            )}
          </Drawer.Body>
        </Drawer.Content>
      </Drawer.Root>
      {picking && (
        <CustomerPicker
          registerId={register.id}
          canAdd={permissions.canAddCustomers}
          onChoose={(chosen) => {
            setCustomer(chosen);
            setPicking(false);
            setAnnouncement(t('sell.customerChosen', { name: chosen.name }));
          }}
          onClose={() => {
            setPicking(false);
          }}
        />
      )}
      {sheet}
      <VisuallyHidden role="status" aria-live="polite">
        {announcement}
      </VisuallyHidden>
    </div>
  );
}
