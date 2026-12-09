import {
  ActionIcon,
  Button,
  Card,
  Group,
  Kbd,
  Modal,
  NumberInput,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue, useHotkeys } from '@mantine/hooks';
import {
  IconArrowLeft,
  IconBarcode,
  IconCloudOff,
  IconLock,
  IconPlus,
  IconSearch,
  IconTruckDelivery,
  IconX,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useShopRetrieve, useSuppliersList } from '@/api/hisabsar';
import { type StockItem, type Supplier, MoneyMethod } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { DayInput } from '@/components/ui/DayInput';
import { EmptyState } from '@/components/ui/EmptyState';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { MoneyText } from '@/components/ui/MoneyText';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterActionIcon, RouterAnchor } from '@/components/ui/RouterLinks';
import { ScanDialog, type ScanResult } from '@/components/ui/scan/ScanDialog';
import { isoDay, nepalDateOf } from '@/lib/calendar';
import { localName } from '@/lib/local-name';
import { findItems, sizeAndColour, useShopItems } from '@/lib/shop-items';

import {
  type DraftLine,
  lineTotal,
  MAX_LINES,
  MAX_QTY,
  MAX_UNIT_COST,
  missing,
  paidNow,
  totals,
  usePurchaseDraft,
} from './draft';
import classes from './purchasing.module.css';
import { SavePurchaseDialog } from './SavePurchaseDialog';
import { SupplierDialog } from './SupplierDialog';
import { useDigits } from '@/lib/use-digits';

const METHODS = Object.values(MoneyMethod);

interface NewPurchaseScreenProps {
  canBuy: boolean;
  /** settings.edit: the shop's VAT rate can be read, to add up VAT before saving. */
  canSeeShop: boolean;
  /** Opened from a supplier's page: that supplier is chosen. */
  startSupplierId: string | undefined;
  onSaved: (purchaseId: string) => void;
}

/** New purchase (2C): copy a supplier's bill, scan its pieces, and save them into stock. */
export function NewPurchaseScreen(props: NewPurchaseScreenProps) {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader
        title={t('purchases.newTitle')}
        breadcrumb={[t('nav.purchases'), t('purchases.newTitle')]}
        back={
          <RouterActionIcon to="/purchases" variant="subtle" aria-label={t('nav.purchases')}>
            <IconArrowLeft size={20} stroke={1.75} />
          </RouterActionIcon>
        }
      />
      {props.canBuy ? (
        <Entry {...props} />
      ) : (
        <EmptyState
          icon={IconLock}
          title={t('purchases.notAllowedTitle')}
          description={t('purchases.notAllowedBody')}
        />
      )}
    </>
  );
}

function Entry({ canSeeShop, startSupplierId, onSaved }: NewPurchaseScreenProps) {
  const digits = useDigits();
  const { t } = useTranslation();
  const touch = useTouchMode();
  const draft = usePurchaseDraft();
  const shop = useShopRetrieve({ query: { enabled: canSeeShop } });
  const suppliers = useSuppliersList({ show: 'active', limit: 200 });
  const [reviewing, setReviewing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [tried, setTried] = useState(false);

  // A bill date to start with: today, as most bills are entered the day they arrive.
  const { billedOn, supplierId, set } = draft;
  useEffect(() => {
    if (!billedOn) set({ billedOn: isoDay(nepalDateOf(new Date())) });
    if (startSupplierId && !supplierId) set({ supplierId: startSupplierId });
  }, [billedOn, supplierId, startSupplierId, set]);

  const rateBp = draft.withVat ? (shop.data?.vatRateBp ?? 0) : 0;
  const sums = totals(draft.lines, rateBp);
  const gaps = missing(draft, sums.totalNpr);
  const supplier = suppliers.data?.results.find((s) => s.id === draft.supplierId) ?? null;

  const review = () => {
    setTried(true);
    if (gaps.length === 0) setReviewing(true);
  };
  useHotkeys([['mod+Enter', review]], []);

  return (
    <div className={classes.entryLayout}>
      <Stack gap="md">
        <BillCard
          supplier={supplier}
          suppliers={suppliers.data?.results ?? []}
          rateBp={canSeeShop ? (shop.data?.vatRateBp ?? null) : null}
          vatInCost={shop.data?.purchaseVatInCost ?? false}
          tried={tried}
        />
        <ItemsCard tried={tried} />
      </Stack>
      <Card padding="lg" className={classes.payCard}>
        <Title order={3} size="h4" mb="md">
          {t('purchases.payment')}
        </Title>
        <dl className={classes.totals}>
          <div>
            <dt>{t('purchases.piecesLabel')}</dt>
            <dd className="hs-num">{digits(sums.pieces)}</dd>
          </div>
          {draft.withVat && (
            <>
              <div>
                <dt>{t('purchases.subtotal')}</dt>
                <dd>
                  <MoneyText value={sums.subtotalNpr} />
                </dd>
              </div>
              <div>
                <dt>
                  {shop.data
                    ? t('purchases.vat', { rate: shop.data.vatRateBp / 100 })
                    : t('purchases.vatLater')}
                </dt>
                <dd>{shop.data && <MoneyText value={sums.vatNpr} />}</dd>
              </div>
            </>
          )}
          <div className={classes.grandTotal}>
            <dt>{t('purchases.total')}</dt>
            <dd>
              <MoneyText value={sums.totalNpr} fw={700} className={classes.figure} />
            </dd>
          </div>
        </dl>

        <Stack gap="md" mt="md">
          <Stack gap={4}>
            <Text fw={500} size={touch ? 'md' : 'sm'} id="paid-now">
              {t('purchases.paidNow')}
            </Text>
            <SegmentedControl
              aria-labelledby="paid-now"
              fullWidth
              data={(['all', 'part', 'none'] as const).map((value) => ({
                value,
                label: t(`purchases.paidChoice.${value}`),
              }))}
              value={draft.paid}
              onChange={(value) => {
                set({ paid: value });
              }}
            />
          </Stack>
          {draft.paid === 'part' && (
            <MoneyInput
              label={t('purchases.amountPaid')}
              value={draft.partNpr}
              onChange={(partNpr) => {
                set({ partNpr });
              }}
              error={tried && gaps.includes('part') ? t('purchases.missing.part') : null}
            />
          )}
          {draft.paid !== 'none' && (
            <Stack gap={4}>
              <Text fw={500} size={touch ? 'md' : 'sm'} id="paid-by">
                {t('purchases.paidBy')}
              </Text>
              <SegmentedControl
                aria-labelledby="paid-by"
                fullWidth
                data={METHODS.map((value) => ({ value, label: t(`purchases.methods.${value}`) }))}
                value={draft.paidBy}
                onChange={(value) => {
                  set({ paidBy: value });
                }}
              />
            </Stack>
          )}
          <Text size="sm" c={hs('text2')}>
            {t('purchases.notFromDrawer')}
          </Text>
          {supplier && sums.totalNpr > 0 && (
            <dl className={classes.totals}>
              <div>
                <dt>{t('purchases.owedAfterBill')}</dt>
                <dd>
                  <MoneyText
                    value={supplier.balanceNpr + sums.totalNpr - paidNow(draft, sums.totalNpr)}
                    fw={600}
                  />
                </dd>
              </div>
            </dl>
          )}
          <TextInput
            label={t('purchases.note')}
            placeholder={t('purchases.notePlaceholder')}
            maxLength={200}
            value={draft.note}
            onChange={(e) => {
              set({ note: e.currentTarget.value });
            }}
          />
        </Stack>

        {tried && gaps.length > 0 && (
          <Text size="sm" c={hs('dangerText')} mt="md" aria-live="polite">
            {t(`purchases.missing.${gaps[0] ?? 'lines'}`)}
          </Text>
        )}
        <div className={classes.entryActions}>
          {(draft.lines.length > 0 || draft.refNo) && (
            <Button
              variant="default"
              onClick={() => {
                setClearing(true);
              }}
            >
              {t('purchases.startOver')}
            </Button>
          )}
          <Button onClick={review} rightSection={touch ? null : <Kbd size="xs">Ctrl ↵</Kbd>}>
            {t('purchases.review')}
          </Button>
        </div>
        <Text size="xs" c={hs('text2')} mt="sm">
          {t('purchases.keptOnDevice')}
        </Text>
      </Card>

      {reviewing && supplier && (
        <SavePurchaseDialog
          supplier={supplier}
          rateBp={rateBp}
          vatInCost={shop.data?.purchaseVatInCost ?? false}
          onClose={() => {
            setReviewing(false);
          }}
          onSaved={(id) => {
            setReviewing(false);
            setTried(false);
            onSaved(id);
          }}
        />
      )}
      <Modal
        opened={clearing}
        onClose={() => {
          setClearing(false);
        }}
        title={t('purchases.startOver')}
        closeButtonProps={{ 'aria-label': t('app.close') }}
      >
        <Stack gap="md">
          <Text>{t('purchases.startOverConfirm')}</Text>
          <Group justify="flex-end" gap="sm">
            <Button
              variant="default"
              data-autofocus
              onClick={() => {
                setClearing(false);
              }}
            >
              {t('purchases.keep')}
            </Button>
            <Button
              color="maroon.6"
              onClick={() => {
                draft.clear();
                setTried(false);
                setClearing(false);
              }}
            >
              {t('purchases.startOver')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </div>
  );
}

interface BillCardProps {
  supplier: Supplier | null;
  suppliers: Supplier[];
  /** The shop's VAT rate, or null when this user cannot read it. */
  rateBp: number | null;
  vatInCost: boolean;
  tried: boolean;
}

/** The supplier's bill: who, which bill, when, and whether it shows VAT. */
function BillCard({ supplier, suppliers, rateBp, vatInCost, tried }: BillCardProps) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const draft = usePurchaseDraft();
  const [adding, setAdding] = useState(false);
  const [typed, setTyped] = useState('');
  const gaps = missing(draft, 0);
  const error = (gap: 'supplier' | 'refNo') =>
    tried && gaps.includes(gap) ? t(`purchases.missing.${gap}`) : null;

  return (
    <Card padding="lg">
      <Title order={3} size="h4" mb="md">
        {t('purchases.supplierBill')}
      </Title>
      <Stack gap="md">
        <div>
          <Select
            required
            searchable
            label={t('purchases.supplier')}
            placeholder={t('purchases.chooseSupplier')}
            data={suppliers.map((s) => ({ value: s.id, label: s.name }))}
            value={draft.supplierId}
            onChange={(supplierId) => {
              draft.set({ supplierId });
            }}
            onSearchChange={setTyped}
            nothingFoundMessage={t('purchases.noSupplier')}
            description={
              supplier && supplier.balanceNpr !== 0 ? (
                <>
                  {supplier.balanceNpr > 0 ? t('suppliers.youOwe') : t('suppliers.owesYou')}{' '}
                  <MoneyText value={Math.abs(supplier.balanceNpr)} inherit />
                </>
              ) : undefined
            }
            error={error('supplier')}
          />
          <Button
            variant="subtle"
            color="teal"
            size={touch ? 'lg' : 'compact-sm'}
            mt={6}
            px={touch ? 'sm' : 4}
            leftSection={<IconPlus size={16} stroke={1.75} />}
            onClick={() => {
              setAdding(true);
            }}
          >
            {t('purchases.addSupplier')}
          </Button>
        </div>
        <div className={classes.billRow}>
          <TextInput
            required
            className={classes.billNo}
            label={t('purchases.refNo')}
            description={t('purchases.refNoHelp')}
            maxLength={40}
            value={draft.refNo}
            onChange={(e) => {
              draft.set({ refNo: e.currentTarget.value });
            }}
            error={error('refNo')}
          />
          {draft.billedOn && (
            <DayInput
              required
              label={t('purchases.billedOn')}
              value={draft.billedOn}
              onChange={(billedOn) => {
                draft.set({ billedOn });
              }}
            />
          )}
        </div>
        <Switch
          size={touch ? 'lg' : 'md'}
          label={t('purchases.withVat')}
          description={
            rateBp == null
              ? t('purchases.withVatHelpLater')
              : t(vatInCost ? 'purchases.withVatHelpInCost' : 'purchases.withVatHelp', {
                  rate: rateBp / 100,
                })
          }
          checked={draft.withVat}
          onChange={(e) => {
            draft.set({ withVat: e.currentTarget.checked });
          }}
        />
      </Stack>
      {adding && (
        <SupplierDialog
          supplier={null}
          startName={typed}
          onClose={() => {
            setAdding(false);
          }}
          onSaved={(saved) => {
            draft.set({ supplierId: saved.id });
          }}
        />
      )}
    </Card>
  );
}

type Said = { ok: boolean; message: string } | null;

/** The bill's lines: scan or search each item, then pieces and cost as on the bill. */
function ItemsCard({ tried }: { tried: boolean }) {
  const { t, i18n } = useTranslation();
  const touch = useTouchMode();
  const catalog = useShopItems();
  const draft = usePurchaseDraft();
  const scanRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [debounced] = useDebouncedValue(query, 150);
  const [said, setSaid] = useState<Said>(null);
  const [last, setLast] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const items = catalog.data ?? [];
  const results = /^\d+$/.test(debounced.trim()) ? [] : findItems(items, debounced);
  useHotkeys([['F2', () => scanRef.current?.focus()]], []);

  const name = (item: { name: string; nameNe: string }) => localName(item, i18n.language);
  const label = (item: Pick<StockItem, 'size' | 'colour'>) =>
    sizeAndColour(item) || t('purchases.single');

  const add = (item: StockItem): ScanResult => {
    const already = draft.lines.find((l) => l.variantId === item.variantId);
    if (!already && draft.lines.length >= MAX_LINES) {
      const message = t('purchases.full');
      setSaid({ ok: false, message });
      return { ok: false, message };
    }
    draft.addOne(item);
    setLast(item.variantId);
    const message = t('purchases.scanAdded', {
      name: name(item),
      item: label(item),
      qty: Math.min((already?.qty ?? 0) + 1, MAX_QTY),
    });
    setSaid({ ok: true, message });
    return { ok: true, message };
  };

  const byBarcode = (code: string): ScanResult => {
    const item = items.find((i) => i.barcode === code.trim());
    if (item) return add(item);
    const message = t('purchases.barcodeUnknown', { code: code.trim() });
    setSaid({ ok: false, message });
    return { ok: false, message };
  };

  // Enter: a scanner types the barcode and presses Enter; a search with one item left adds it.
  const submit = () => {
    const typed = query.trim();
    if (!typed) return;
    const found = findItems(items, typed);
    const exact = items.find((i) => i.barcode === typed);
    if (exact) add(exact);
    else if (found.length === 1 && found[0]) add(found[0]);
    else if (/^\d{4,}$/.test(typed)) byBarcode(typed);
    else return;
    setQuery('');
  };

  const missingCost = tried && draft.lines.some((l) => l.unitCostNpr == null);

  return (
    <Card padding="lg">
      <Group justify="space-between" mb="md" align="baseline">
        <Title order={3} size="h4">
          {t('purchases.items')}
        </Title>
        <Text size="sm" c={hs('text2')} className="hs-num">
          {t('purchases.itemCount', { count: draft.lines.length })}
        </Text>
      </Group>
      {catalog.isPending ? (
        <Skeleton h="2.5rem" aria-busy />
      ) : catalog.isError ? (
        <EmptyState
          icon={IconCloudOff}
          title={t('routeError.title')}
          description={t('routeError.body')}
          action={
            <Button variant="default" onClick={() => void catalog.refetch()}>
              {t('routeError.retry')}
            </Button>
          }
        />
      ) : (
        <>
          <div className={classes.scanRow}>
            <TextInput
              ref={scanRef}
              flex={1}
              type="search"
              aria-label={t('purchases.scanBox')}
              placeholder={t('purchases.scanPlaceholder')}
              leftSection={<IconSearch size={18} stroke={1.75} />}
              rightSection={touch ? null : <Kbd size="xs">F2</Kbd>}
              rightSectionWidth={44}
              rightSectionPointerEvents="none"
              value={query}
              onFocus={(e) => {
                e.currentTarget.select();
              }}
              onChange={(e) => {
                setQuery(e.currentTarget.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submit();
                }
              }}
              enterKeyHint="search"
              autoComplete="off"
            />
            <Button
              variant="default"
              leftSection={<IconBarcode size={20} stroke={1.75} />}
              onClick={() => {
                setScanning(true);
              }}
            >
              {t('purchases.scan')}
            </Button>
          </div>
          {results.length > 0 && (
            <div className={classes.results} role="list" aria-label={t('purchases.scanBox')}>
              {results.map((item) => (
                <div key={item.variantId} className={classes.result} role="listitem">
                  <div className={classes.lineName}>
                    <Text size="sm" fw={600} truncate>
                      {name(item)}
                    </Text>
                    <Text size="sm" c={hs('text2')}>
                      {[item.code, label(item)].join(' · ')}
                    </Text>
                  </div>
                  <ActionIcon
                    variant="default"
                    aria-label={t('purchases.add', { item: `${name(item)} ${label(item)}` })}
                    onClick={() => {
                      add(item);
                      setQuery('');
                      if (!touch) scanRef.current?.focus();
                    }}
                  >
                    <IconPlus size={18} stroke={1.75} />
                  </ActionIcon>
                </div>
              ))}
            </div>
          )}
          {debounced.trim() && results.length === 0 && !/^\d+$/.test(debounced.trim()) && (
            <Text size="sm" c={hs('text2')} mt="xs">
              {t('purchases.noMatch', { query: debounced.trim() })}{' '}
              <RouterAnchor to="/products/new" inherit>
                {t('purchases.addProduct')}
              </RouterAnchor>
            </Text>
          )}
          <Text
            size="sm"
            mt="xs"
            mih="1.5em"
            aria-live="polite"
            c={said && !said.ok ? hs('dangerText') : hs('text2')}
          >
            {said?.message}
          </Text>
        </>
      )}

      {draft.lines.length === 0 ? (
        <EmptyState
          icon={IconTruckDelivery}
          title={t('purchases.emptyLinesTitle')}
          description={t('purchases.emptyLinesBody')}
          action={
            <RouterAnchor to="/products/new" size="sm">
              {t('purchases.newItemHelp')}
            </RouterAnchor>
          }
        />
      ) : (
        <Stack
          component="ul"
          gap={0}
          p={0}
          m={0}
          className={classes.plainList}
          aria-label={t('purchases.items')}
        >
          {draft.lines.map((line) => (
            <LineRow
              key={line.variantId}
              line={line}
              name={name(line)}
              label={label(line)}
              justAdded={line.variantId === last}
              costMissing={missingCost && line.unitCostNpr == null}
            />
          ))}
        </Stack>
      )}
      {missingCost && (
        <Text size="sm" c={hs('dangerText')} mt="xs">
          {t('purchases.missing.cost')}
        </Text>
      )}

      <ScanDialog
        opened={scanning}
        onClose={() => {
          setScanning(false);
          if (!touch) scanRef.current?.focus();
        }}
        onScan={byBarcode}
      />
    </Card>
  );
}

interface LineRowProps {
  line: DraftLine;
  name: string;
  label: string;
  justAdded: boolean;
  costMissing: boolean;
}

/** One line of the bill: pieces and cost each, as printed, and what it comes to. */
function LineRow({ line, name, label, justAdded, costMissing }: LineRowProps) {
  const { t } = useTranslation();
  const setLine = usePurchaseDraft((s) => s.setLine);
  const remove = usePurchaseDraft((s) => s.remove);
  const title = `${name} ${label}`;
  return (
    <li className={`${classes.line} ${justAdded ? classes.justAdded : ''}`}>
      <div className={classes.lineName}>
        <Text fw={600} truncate>
          {name}
        </Text>
        <Text size="sm" c={hs('text2')}>
          {[line.code, label].join(' · ')}
        </Text>
      </div>
      <div className={classes.lineFields}>
        <NumberInput
          className={classes.qtyInput}
          label={t('purchases.qty')}
          aria-label={t('purchases.qtyOf', { item: title })}
          hideControls
          min={1}
          max={MAX_QTY}
          allowDecimal={false}
          allowNegative={false}
          clampBehavior="strict"
          inputMode="numeric"
          value={line.qty}
          onChange={(value) => {
            setLine(line.variantId, { qty: typeof value === 'number' && value > 0 ? value : 1 });
          }}
        />
        <MoneyInput
          className={classes.costInput}
          label={t('purchases.costEach')}
          aria-label={t('purchases.costOf', { item: title })}
          max={MAX_UNIT_COST}
          inputMode="numeric"
          value={line.unitCostNpr}
          onChange={(unitCostNpr) => {
            setLine(line.variantId, { unitCostNpr });
          }}
          error={costMissing}
          description={
            line.lastCostNpr == null ? (
              t('purchases.noLastCost')
            ) : (
              <>
                {t('purchases.lastCost')} <MoneyText value={line.lastCostNpr} inherit />
              </>
            )
          }
        />
        <div className={classes.lineAmount}>
          <Text size="xs" c={hs('text2')}>
            {t('purchases.amount')}
          </Text>
          <MoneyText value={lineTotal(line)} fw={600} />
        </div>
        <ActionIcon
          variant="subtle"
          className={classes.lineRemove}
          aria-label={t('purchases.remove', { item: title })}
          onClick={() => {
            remove(line.variantId);
          }}
        >
          <IconX size={18} stroke={1.75} />
        </ActionIcon>
      </div>
    </li>
  );
}
