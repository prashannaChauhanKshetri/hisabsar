import {
  ActionIcon,
  Button,
  Card,
  Group,
  Kbd,
  Modal,
  NumberInput,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useDebouncedValue, useHotkeys } from '@mantine/hooks';
import {
  IconArrowLeft,
  IconBarcode,
  IconClipboardList,
  IconCloudOff,
  IconLock,
  IconMinus,
  IconPlus,
  IconSearch,
  IconX,
} from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { StockItem } from '@/api/model';
import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';
import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterActionIcon } from '@/components/ui/RouterLinks';
import { ScanDialog, type ScanResult } from '@/components/ui/scan/ScanDialog';
import { localName } from '@/lib/local-name';

import { useCountCatalog } from './api';
import { type CountedItem, findItems, MAX_COUNT_LINES, MAX_PIECES, useCountDraft } from './count';
import { CountReview } from './CountReview';
import { PastCounts } from './PastCounts';
import { sizeAndColour } from './stock';
import classes from './stock.module.css';

/** Count stock (2B): scan a shelf, see what differs from the books, post the corrections. */
export function CountScreen({ canCount }: { canCount: boolean }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<'counting' | 'review'>('counting');
  const [openCount, setOpenCount] = useState<string | null>(null);
  return (
    <>
      <PageHeader
        title={t('stock.countTitle')}
        breadcrumb={[t('nav.stock'), t('stock.countTitle')]}
        back={
          <RouterActionIcon to="/stock" variant="subtle" aria-label={t('nav.stock')}>
            <IconArrowLeft size={20} stroke={1.75} />
          </RouterActionIcon>
        }
      />
      {canCount ? (
        <div className={classes.countLayout}>
          {step === 'counting' ? (
            <Counting
              onReview={() => {
                setStep('review');
              }}
            />
          ) : (
            <CountReview
              onBack={() => {
                setStep('counting');
              }}
              onPosted={(countId) => {
                setStep('counting');
                setOpenCount(countId);
              }}
            />
          )}
          <PastCounts openCount={openCount} onOpenCount={setOpenCount} />
        </div>
      ) : (
        <EmptyState
          icon={IconLock}
          title={t('stock.countNotAllowedTitle')}
          description={t('stock.countNotAllowedBody')}
        />
      )}
    </>
  );
}

type Said = { ok: boolean; message: string } | null;

function Counting({ onReview }: { onReview: () => void }) {
  const { t, i18n } = useTranslation();
  const touch = useTouchMode();
  const catalog = useCountCatalog();
  const draft = useCountDraft();
  const scanRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [debounced] = useDebouncedValue(query, 150);
  const [said, setSaid] = useState<Said>(null);
  const [last, setLast] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [clearing, setClearing] = useState(false);

  const items = catalog.data ?? [];
  const pieces = draft.items.reduce((n, i) => n + i.counted, 0);
  const full = draft.items.length >= MAX_COUNT_LINES;
  // While counting, the books are not shown: a count that knows the answer tends to find it.
  const results = /^\d+$/.test(debounced.trim()) ? [] : findItems(items, debounced);

  useEffect(() => {
    if (!touch) scanRef.current?.focus();
  }, [touch]);
  useHotkeys(
    [
      ['F2', () => scanRef.current?.focus()],
      [
        'mod+Enter',
        () => {
          if (draft.items.length > 0) onReview();
        },
      ],
    ],
    [],
  );

  const name = (item: { name: string; nameNe: string }) => localName(item, i18n.language);
  const label = (item: CountedItem | StockItem) => sizeAndColour(item) || t('stock.single');

  /** One more of this item; says so where the person scanning is looking. */
  const count = (item: StockItem): ScanResult => {
    const already = draft.items.find((i) => i.variantId === item.variantId);
    if (!already && full) {
      const message = t('stock.countFull');
      setSaid({ ok: false, message });
      return { ok: false, message };
    }
    draft.countOne(item);
    setLast(item.variantId);
    const message = t('stock.scanAdded', {
      name: name(item),
      item: label(item),
      qty: Math.min((already?.counted ?? 0) + 1, MAX_PIECES),
    });
    setSaid({ ok: true, message });
    return { ok: true, message };
  };

  const byBarcode = (code: string): ScanResult => {
    const item = items.find((i) => i.barcode === code.trim());
    if (item) return count(item);
    const message = t('stock.barcodeUnknown', { code: code.trim() });
    setSaid({ ok: false, message });
    return { ok: false, message };
  };

  // Enter: a scanner types the barcode and presses Enter; a search with one item left counts it.
  const submit = () => {
    const typed = query.trim();
    if (!typed) return;
    const found = findItems(items, typed);
    const exact = items.find((i) => i.barcode === typed);
    if (exact) count(exact);
    else if (found.length === 1 && found[0]) count(found[0]);
    else if (/^\d{4,}$/.test(typed)) byBarcode(typed);
    else return;
    setQuery('');
  };

  if (catalog.isPending) {
    return <Skeleton h="20rem" radius="lg" aria-busy />;
  }
  if (catalog.isError) {
    return (
      <Card>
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
      </Card>
    );
  }

  return (
    <Card padding="lg">
      <Text c={hs('text2')} mb="md">
        {t('stock.countIntro')}
      </Text>
      <div className={classes.scanRow}>
        <TextInput
          ref={scanRef}
          flex={1}
          type="search"
          aria-label={t('stock.scanBox')}
          placeholder={t('stock.scanPlaceholder')}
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
        {/* The camera: a phone's or tablet's, or a laptop's webcam. A USB scanner types into the box. */}
        <Button
          variant="default"
          leftSection={<IconBarcode size={20} stroke={1.75} />}
          onClick={() => {
            setScanning(true);
          }}
        >
          {t('stock.scan')}
        </Button>
      </div>

      {results.length > 0 && (
        <div className={classes.results} role="list" aria-label={t('stock.scanBox')}>
          {results.map((item) => (
            <div key={item.variantId} className={classes.result} role="listitem">
              <div className={classes.countedName}>
                <Text size="sm" fw={600} truncate>
                  {name(item)}
                </Text>
                <Text size="sm" c={hs('text2')}>
                  {[item.code, label(item)].join(' · ')}
                </Text>
              </div>
              <ActionIcon
                variant="default"
                aria-label={t('stock.add', { item: `${name(item)} ${label(item)}` })}
                onClick={() => {
                  count(item);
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
          {t('stock.noMatch', { query: debounced.trim() })}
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

      <Group justify="space-between" mt="md" mb="xs">
        <Title order={3} size="h4">
          {t('stock.counted')}
        </Title>
        <Text size="sm" c={hs('text2')} className="hs-num">
          {t('stock.countedItems', { count: draft.items.length })} ·{' '}
          {t('stock.countedPieces', { count: pieces })}
        </Text>
      </Group>

      {draft.items.length === 0 ? (
        <EmptyState
          icon={IconClipboardList}
          title={t('stock.emptyCountTitle')}
          description={t('stock.emptyCountBody')}
        />
      ) : (
        <Stack
          component="ul"
          gap={0}
          p={0}
          m={0}
          className={classes.plainList}
          aria-label={t('stock.counted')}
        >
          {draft.items.map((item) => (
            <CountedRow
              key={item.variantId}
              item={item}
              name={name(item)}
              label={label(item)}
              justCounted={item.variantId === last}
              onSet={(n) => {
                draft.setCounted(item.variantId, n);
              }}
              onRemove={() => {
                draft.remove(item.variantId);
              }}
            />
          ))}
        </Stack>
      )}

      {draft.items.length > 0 && (
        <Text size="xs" c={hs('text2')} mt="lg">
          {t('stock.keptOnDevice')}
        </Text>
      )}
      <div className={classes.countActions}>
        {draft.items.length > 0 && (
          <Button
            variant="default"
            onClick={() => {
              setClearing(true);
            }}
          >
            {t('stock.startOver')}
          </Button>
        )}
        <Button
          disabled={draft.items.length === 0}
          onClick={onReview}
          rightSection={touch ? null : <Kbd size="xs">Ctrl ↵</Kbd>}
        >
          {t('stock.review')}
        </Button>
      </div>

      <ScanDialog
        opened={scanning}
        onClose={() => {
          setScanning(false);
          if (!touch) scanRef.current?.focus();
        }}
        onScan={byBarcode}
      />
      <Modal
        opened={clearing}
        onClose={() => {
          setClearing(false);
        }}
        title={t('stock.startOver')}
        closeButtonProps={{ 'aria-label': t('app.close') }}
      >
        <Stack gap="md">
          <Text>{t('stock.startOverConfirm')}</Text>
          <Group justify="flex-end" gap="sm">
            <Button
              variant="default"
              data-autofocus
              onClick={() => {
                setClearing(false);
              }}
            >
              {t('stock.cancel')}
            </Button>
            <Button
              color="maroon.6"
              onClick={() => {
                draft.clear();
                setSaid(null);
                setClearing(false);
              }}
            >
              {t('stock.startOver')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Card>
  );
}

interface CountedRowProps {
  item: CountedItem;
  name: string;
  label: string;
  justCounted: boolean;
  onSet: (counted: number) => void;
  onRemove: () => void;
}

/** One counted item: − and + for a pile counted by hand, or type the number. */
function CountedRow({ item, name, label, justCounted, onSet, onRemove }: CountedRowProps) {
  const { t } = useTranslation();
  const title = `${name} ${label}`;
  return (
    <li className={`${classes.counted} ${justCounted ? classes.justCounted : ''}`}>
      <div className={classes.countedName}>
        <Text fw={600} truncate>
          {name}
        </Text>
        <Text size="sm" c={hs('text2')}>
          {[item.code, label].join(' · ')}
        </Text>
      </div>
      <div className={classes.stepper}>
        <ActionIcon
          variant="default"
          aria-label={t('stock.less', { item: title })}
          disabled={item.counted <= 0}
          onClick={() => {
            onSet(item.counted - 1);
          }}
        >
          <IconMinus size={18} stroke={1.75} />
        </ActionIcon>
        <NumberInput
          className={classes.stepperInput}
          aria-label={t('stock.qtyOf', { item: title })}
          hideControls
          min={0}
          max={MAX_PIECES}
          allowDecimal={false}
          allowNegative={false}
          value={item.counted}
          onChange={(value) => {
            onSet(typeof value === 'number' ? value : 0);
          }}
        />
        <ActionIcon
          variant="default"
          aria-label={t('stock.more', { item: title })}
          onClick={() => {
            onSet(item.counted + 1);
          }}
        >
          <IconPlus size={18} stroke={1.75} />
        </ActionIcon>
        <ActionIcon
          variant="subtle"
          aria-label={t('stock.remove', { item: title })}
          onClick={onRemove}
        >
          <IconX size={18} stroke={1.75} />
        </ActionIcon>
      </div>
    </li>
  );
}
