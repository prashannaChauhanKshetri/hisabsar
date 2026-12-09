import { Button, Group, Kbd, Text, TextInput } from '@mantine/core';
import { IconBarcode, IconClockHour4, IconPlus, IconSearch } from '@tabler/icons-react';
import { type ReactNode, type RefObject, useDeferredValue, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { SyncProduct, SyncVariant } from '@/api/model';
import { hs } from '@/app/tokens';
import { EmptyState } from '@/components/ui/EmptyState';
import { RouterButton } from '@/components/ui/RouterLinks';
import { localName } from '@/lib/local-name';

import { ProductTile } from './ProductTile';
import { useRecent } from './recent';
import { matchProducts, MAX_RESULTS, variantByBarcode } from './search';
import { ScanDialog, type ScanResult } from '@/components/ui/scan/ScanDialog';
import classes from './sell.module.css';
import type { SellCatalog } from './use-sell-catalog';
import { VariantPicker } from './VariantPicker';

interface CatalogPanelProps {
  catalog: SellCatalog;
  onAdd: (variant: SyncVariant, product: SyncProduct) => void;
  searchRef: RefObject<HTMLInputElement | null>;
  /** Touch screens: no keyboard hints, and no focus jumps that would pop up the on-screen keyboard. */
  touch: boolean;
  /** Nothing found: offer to add the product (rule 3). The cart stays as it is. */
  canAddProducts: boolean;
  className?: string | undefined;
  /** Shown above the search, e.g. an exchange in progress (phones: the cart is out of sight). */
  top?: ReactNode;
}

/** The "Recent" chip's id among the category chips. */
const RECENT = 'recent';

/** The right side of the counter: search (name, code or barcode), category chips, product tiles. */
export function CatalogPanel({
  catalog,
  onAdd,
  searchRef,
  touch,
  canAddProducts,
  className,
  top,
}: CatalogPanelProps) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [picking, setPicking] = useState<SyncProduct | null>(null);
  // Typing stays instant on a cheap tablet; the tiles catch up a frame later.
  const deferredQuery = useDeferredValue(query);

  // The counter's first job is finding an item, and a scanner types here too. Not on touch
  // screens, where it would pop the on-screen keyboard over the catalog.
  useEffect(() => {
    if (!touch) searchRef.current?.focus();
  }, [touch, searchRef]);

  // Any device may scan with its camera: have the decoder ready before the network can drop.
  useEffect(() => {
    void import('@/lib/barcode-reader')
      .then((reader) => reader.prepareReader())
      .catch(() => undefined); // offline now; tried again when Scan opens
  }, []);

  const recentIds = useRecent((s) => s.productIds);
  // "Recent" keeps the order things were sold in; a search narrows it.
  const recent = categoryId === RECENT;
  const found = recent
    ? matchProducts(
        recentIds.flatMap((id) => catalog.products.filter((p) => p.id === id)),
        deferredQuery,
        null,
        { keepOrder: true },
      )
    : matchProducts(catalog.products, deferredQuery, categoryId);
  const shown = found.slice(0, MAX_RESULTS);
  const productOf = (id: string) => catalog.products.find((p) => p.id === id);
  const stockOf = (product: SyncProduct) =>
    (catalog.variantsOf.get(product.id) ?? []).reduce((n, v) => n + catalog.onHand(v.id), 0);

  const backToSearch = () => {
    if (!touch) searchRef.current?.focus();
  };

  const pick = (product: SyncProduct) => {
    const variants = catalog.variantsOf.get(product.id) ?? [];
    if (variants.length === 1 && variants[0]) {
      onAdd(variants[0], product);
      backToSearch();
    } else {
      setPicking(product);
    }
  };

  /** Adds the item with this barcode, if there is one: the lookup for typed and scanned tags alike. */
  const addByBarcode = (code: string) => {
    const variant = variantByBarcode(catalog.allVariants, code);
    const product = variant && productOf(variant.productId);
    if (!variant || !product) return null;
    onAdd(variant, product);
    return { variant, product };
  };

  const scan = (code: string): ScanResult => {
    const added = addByBarcode(code);
    if (!added) return { ok: false, message: t('sell.barcodeUnknown', { code }) };
    const { size, colour } = added.variant;
    const name = localName(added.product, i18n.language);
    return { ok: true, message: t('sell.scanAdded', { name, size, colour }) };
  };

  // Enter: a barcode adds its item at once (that is what a scanner sends); a search with one
  // product left opens it.
  const submit = () => {
    if (addByBarcode(query)) {
      setQuery('');
      return;
    }
    const matches = recent ? found : matchProducts(catalog.products, query, categoryId);
    if (matches.length === 1 && matches[0]) {
      pick(matches[0]);
    } else if (matches.length === 0 && /^\d{4,}$/.test(query.trim())) {
      setUnknownBarcode(query.trim());
      // The next scan replaces this one instead of being typed after it.
      searchRef.current?.select();
    }
  };

  const categoryButton = (id: string | null, label: string) => (
    <Button
      key={id ?? 'all'}
      size={touch ? 'lg' : 'compact-md'}
      radius="xl"
      variant={categoryId === id ? 'filled' : 'default'}
      aria-pressed={categoryId === id}
      onClick={() => {
        setCategoryId(id);
      }}
    >
      {label}
    </Button>
  );

  return (
    <section className={`${classes.catalog} ${className ?? ''}`} aria-label={t('sell.searchLabel')}>
      {top}
      <Group gap="xs" align="flex-start" wrap="nowrap">
        <TextInput
          ref={searchRef}
          className={classes.search}
          type="search"
          aria-label={t('sell.searchLabel')}
          placeholder={t('sell.searchPlaceholder')}
          leftSection={<IconSearch size={18} stroke={1.75} />}
          rightSection={touch ? null : <Kbd size="xs">F2</Kbd>}
          rightSectionWidth={44}
          rightSectionPointerEvents="none"
          value={query}
          error={unknownBarcode && t('sell.barcodeUnknown', { code: unknownBarcode })}
          // Coming back to the box selects what is in it, so the next scan or search replaces it.
          onFocus={(event) => {
            event.currentTarget.select();
          }}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            setUnknownBarcode(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              submit();
            }
          }}
          enterKeyHint="search"
          autoComplete="off"
        />
        {/* The camera: a phone's or tablet's, or a laptop's webcam. A USB scanner types into the box. */}
        <Button
          variant="default"
          leftSection={<IconBarcode size={20} stroke={1.75} />}
          onClick={() => {
            setScanning(true);
          }}
        >
          {t('sell.scan')}
        </Button>
      </Group>

      {catalog.products.length > 0 && (
        <div className={classes.chips} role="group" aria-label={t('sell.categories')}>
          {categoryButton(null, t('sell.allCategories'))}
          {categoryButton(RECENT, t('sell.recent'))}
          {catalog.categories.map((c) => categoryButton(c.id, localName(c, i18n.language)))}
        </div>
      )}

      <div className={classes.results}>
        {catalog.products.length === 0 ? (
          <EmptyState
            icon={IconSearch}
            title={t('sell.noProductsTitle')}
            description={t('sell.noProductsBody')}
          />
        ) : recent && recentIds.length === 0 ? (
          <EmptyState
            icon={IconClockHour4}
            title={t('sell.noRecentTitle')}
            description={t('sell.noRecentBody')}
          />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={IconSearch}
            title={t('sell.noResultsTitle', { query: deferredQuery.trim() })}
            description={t('sell.noResultsBody')}
            action={
              canAddProducts && (
                <RouterButton
                  to="/products/new"
                  variant="default"
                  leftSection={<IconPlus size={18} stroke={1.75} />}
                >
                  {t('sell.addProduct')}
                </RouterButton>
              )
            }
          />
        ) : (
          <>
            <ul className={classes.tiles}>
              {shown.map((product) => (
                <li key={product.id}>
                  <ProductTile
                    product={product}
                    variants={catalog.variantsOf.get(product.id) ?? []}
                    stock={stockOf(product)}
                    onPick={pick}
                  />
                </li>
              ))}
            </ul>
            {found.length > shown.length && (
              <Text size="sm" c={hs('text2')} ta="center" mt="sm">
                {t('sell.moreResults', { count: MAX_RESULTS })}
              </Text>
            )}
          </>
        )}
      </div>

      <ScanDialog
        opened={scanning}
        onClose={() => {
          setScanning(false);
          backToSearch();
        }}
        onScan={scan}
      />
      <VariantPicker
        product={picking}
        variants={picking ? (catalog.variantsOf.get(picking.id) ?? []) : []}
        sizes={catalog.sizes}
        colours={catalog.colours}
        onHand={catalog.onHand}
        onPick={(variant) => {
          if (picking) onAdd(variant, picking);
          setPicking(null);
          backToSearch();
        }}
        onClose={() => {
          setPicking(null);
          backToSearch();
        }}
      />
    </section>
  );
}
