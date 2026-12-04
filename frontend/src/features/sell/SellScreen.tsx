import { Center, Drawer, Loader, VisuallyHidden } from '@mantine/core';
import { useHotkeys, useMediaQuery } from '@mantine/hooks';
import { IconCloudDownload, IconDeviceDesktop, IconLock } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';

import type { SyncProduct, SyncVariant } from '@/api/model';
import { useTouchMode } from '@/app/touch-mode';
import { EmptyState } from '@/components/ui/EmptyState';
import { RouterButton } from '@/components/ui/RouterLinks';
import { BillMathsError, computeBill } from '@/lib/bill-maths';
import { type DeviceRegister, useDevice } from '@/lib/device';
import { formatNpr } from '@/lib/money';
import { deviceDb } from '@/lib/offline/db';
import { usePreferences } from '@/lib/preferences';

import { BillPrint } from './BillPrint';
import { itemCount, useCart } from './cart-store';
import { type BillState, CartPanel } from './CartPanel';
import { CatalogPanel } from './CatalogPanel';
import { CheckoutPanel, type CompletedSale } from './CheckoutPanel';
import { holdCart, pruneHolds, recallCart, useHeldCarts } from './holds';
import { PhoneCartBar } from './PhoneCartBar';
import { SaleDone } from './SaleDone';
import { localName } from './search';
import classes from './sell.module.css';
import { type SellCatalog, useSellCatalog } from './use-sell-catalog';

/** The Sell screen (plan §12.7.1): checks it can sell here, then shows the counter. */
export function SellScreen({ canSell }: { canSell: boolean }) {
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
  return <Counter catalog={catalog} register={register} />;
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

/** The bill's logo, loaded: printing at once would leave it out. Offline it may never come (1 s). */
async function logoReady() {
  const logo = document.querySelector<HTMLImageElement>('[data-print-root] img');
  if (!logo) return;
  const timeout = new Promise((resolve) => setTimeout(resolve, 1000));
  await Promise.race([logo.decode().catch(() => undefined), timeout]);
}

function Counter({ catalog, register }: { catalog: SellCatalog; register: DeviceRegister }) {
  const { t, i18n } = useTranslation();
  const touch = useTouchMode();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  // Cart beside the catalog from tablets up; on a phone, a bar that opens it (plan §3a).
  const wide = useMediaQuery('(min-width: 48em)', true, { getInitialValueInEffect: false });
  const lines = useCart((s) => s.lines);
  const billDiscount = useCart((s) => s.billDiscount);
  const lastAdded = useCart((s) => s.lastAdded);
  const add = useCart((s) => s.add);
  const load = useCart((s) => s.load);
  const clear = useCart((s) => s.clear);
  const held = useHeldCarts();
  const searchRef = useRef<HTMLInputElement>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const autoPrint = useDevice((s) => s.autoPrint);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [done, setDone] = useState<CompletedSale | null>(null);
  const [saleCount, setSaleCount] = useState(0);
  const [printing, setPrinting] = useState<CompletedSale | null>(null);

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
    void holdCart(deviceDb, { lines, billDiscount }).then(() => {
      clear();
      setAnnouncement(t('sell.heldSaved'));
    });
  };

  const recall = (id: string) => {
    void recallCart(deviceDb, id, { lines, billDiscount }).then((cart) => {
      if (!cart) return;
      load(cart.lines, cart.billDiscount);
      setAnnouncement(t('sell.recalled'));
    });
  };

  const pay = () => {
    if (!bill.amounts) return;
    setCartOpen(false);
    setCheckoutOpen(true);
  };

  /** Only the bill goes to the printer (see bill.module.css); it is taken away afterwards. */
  const print = async (sale: CompletedSale) => {
    flushSync(() => {
      setPrinting(sale);
    });
    await logoReady();
    window.addEventListener(
      'afterprint',
      () => {
        setPrinting(null);
      },
      { once: true },
    );
    window.print();
  };

  const completed = (sale: CompletedSale) => {
    setDone(sale);
    clear();
    if (autoPrint) void print(sale);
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

  useHotkeys(
    [
      ['F2', () => searchRef.current?.focus()],
      ['F4', pay],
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

  const cartPanel = (
    <CartPanel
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
                onPrint={() => {
                  void print(done);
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
                  touch={touch}
                  onBack={backToCart}
                  onCompleted={completed}
                />
              )
            )}
          </Drawer.Body>
        </Drawer.Content>
      </Drawer.Root>
      {printing && <BillPrint sale={printing} shop={catalog.shop} registerCode={register.code} />}
      <VisuallyHidden role="status" aria-live="polite">
        {announcement}
      </VisuallyHidden>
    </div>
  );
}
