import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Kbd,
  Menu,
  Popover,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import {
  IconArrowBackUp,
  IconClockPause,
  IconDiscount,
  IconShoppingCart,
  IconX,
} from '@tabler/icons-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { EmptyState } from '@/components/ui/EmptyState';
import { MoneyText } from '@/components/ui/MoneyText';
import type { BillAmounts, BillMathsErrorCode } from '@/lib/bill-maths';
import { formatTime } from '@/lib/calendar';
import { modKey } from '@/lib/keys';
import { localName } from '@/lib/local-name';
import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import { itemCount, useCart } from './cart-store';
import { CartLineRow } from './CartLineRow';
import { DiscountPopover } from './DiscountPopover';
import type { Held } from './holds';
import classes from './sell.module.css';
import { useDigits } from '@/lib/use-digits';

export interface BillState {
  amounts: BillAmounts | null;
  /** Why the bill cannot be paid yet (a discount larger than its amount); null when it can. */
  problem: BillMathsErrorCode | null;
}

interface CartPanelProps {
  bill: BillState;
  vat: { mode: 'none' | 'included' | 'added'; rateBp: number };
  onHand: (variantId: string) => number;
  held: Held[];
  onHold: () => void;
  onRecall: (id: string) => void;
  onPay: () => void;
  touch: boolean;
  /** On a phone the cart is a sheet over the catalog: this closes it. */
  onClose?: () => void;
  /** Shown above the lines, e.g. an exchange in progress. */
  top?: ReactNode;
  /** Who the bill is for (2D), under the heading. */
  customer?: ReactNode;
}

/** The left side of the counter (plan §12.7.1): lines, totals, Hold/Recall, Clear and Pay. */
export function CartPanel({
  bill,
  vat,
  onHand,
  held,
  onHold,
  onRecall,
  onPay,
  touch,
  onClose,
  top,
  customer,
}: CartPanelProps) {
  const digits = useDigits();
  const { t, i18n } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const lines = useCart((s) => s.lines);
  const billDiscount = useCart((s) => s.billDiscount);
  const lastAdded = useCart((s) => s.lastAdded);
  const setBillDiscount = useCart((s) => s.setBillDiscount);
  const clear = useCart((s) => s.clear);
  const [confirmClear, setConfirmClear] = useState(false);
  const titleId = useId();
  const discountRef = useRef<HTMLButtonElement>(null);
  // Ctrl+D (⌘D): the bill discount (plan §12.5 rule 2). The browser's bookmark key is taken over
  // only on Sell. Works from the search box too, where the cursor usually is.
  useHotkeys([['mod+D', () => discountRef.current?.click()]], []);

  const count = itemCount(lines);
  // The line + and − change (cart-store `step`).
  const keyTarget =
    lines.find((l) => l.variantId === lastAdded?.variantId)?.variantId ?? lines.at(-1)?.variantId;
  const amounts = bill.amounts;
  const lineDiscounts = amounts?.lines.reduce((n, l) => n + l.lineDiscountNpr, 0) ?? 0;
  const afterLineDiscounts = (amounts?.subtotalNpr ?? 0) - lineDiscounts;
  const showBreakdown = amounts !== null && (amounts.discountNpr > 0 || amounts.vatNpr > 0);
  const vatRate = String(vat.rateBp / 100);
  const time = (iso: string) => formatTime(new Date(iso), { nepaliDigits });
  const hint = (key: string) => (touch ? null : <Kbd size="xs">{key}</Kbd>);

  return (
    <section className={classes.cart} aria-labelledby={titleId}>
      <Group className={classes.cartHead} justify="space-between" wrap="nowrap">
        <Group gap="xs">
          <Title order={2} size="h4" id={titleId}>
            {t('sell.cart')}
          </Title>
          {count > 0 && (
            <Text span size="sm" c={hs('text2')} className="hs-num">
              {t('sell.items', { count })}
            </Text>
          )}
        </Group>
        {held.length > 0 && (
          <Menu position="bottom-end" width="20rem">
            <Menu.Target>
              <Button
                variant="subtle"
                color="teal"
                size={touch ? 'lg' : 'compact-md'}
                leftSection={<IconClockPause size={18} stroke={1.75} />}
                rightSection={
                  held.length > 0 && (
                    <Badge size="sm" circle color="teal">
                      {digits(held.length)}
                    </Badge>
                  )
                }
              >
                {t('sell.held')}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {lines.length > 0 && <Menu.Label>{t('sell.heldSwapHelp')}</Menu.Label>}
              {held.map((h) => (
                <Menu.Item
                  key={h.id}
                  onClick={() => {
                    onRecall(h.id);
                  }}
                >
                  <Text size="sm" fw={600} lineClamp={1}>
                    {h.lines.map((l) => localName(l, i18n.language)).join(', ')}
                  </Text>
                  <Text size="xs" c={hs('text2')} className="hs-num">
                    {t('sell.items', { count: itemCount(h.lines) })} ·{' '}
                    {t('sell.heldAt', { time: time(h.createdAt) })}
                  </Text>
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        )}
        {onClose && (
          <ActionIcon variant="subtle" color="teal" aria-label={t('app.close')} onClick={onClose}>
            <IconX size={20} stroke={1.75} />
          </ActionIcon>
        )}
      </Group>

      {customer}
      {top && <div className={classes.cartTop}>{top}</div>}
      {lines.length === 0 ? (
        <div className={classes.lines}>
          <EmptyState
            icon={IconShoppingCart}
            title={t('sell.cartEmptyTitle')}
            description={t('sell.cartEmptyBody')}
          />
        </div>
      ) : (
        <ul className={classes.lines} aria-label={t('sell.cart')}>
          {lines.map((line, i) => (
            <CartLineRow
              key={line.variantId}
              line={line}
              amounts={amounts?.lines[i] ?? null}
              onHand={onHand(line.variantId)}
              flashAt={lastAdded?.variantId === line.variantId ? lastAdded.at : null}
              touch={touch}
              keyTarget={line.variantId === keyTarget}
            />
          ))}
        </ul>
      )}

      <div className={classes.totals}>
        <RemovedStrip touch={touch} />
        {lines.length > 0 && (
          <Stack gap={4} mb="sm">
            {showBreakdown && (
              <Row label={t('sell.subtotal')}>
                <MoneyText value={amounts.subtotalNpr} size="sm" />
              </Row>
            )}
            <Row
              label={
                <DiscountPopover
                  label={t('sell.billDiscount')}
                  value={billDiscount}
                  base={Math.max(afterLineDiscounts, 0)}
                  onChange={setBillDiscount}
                  target={(toggle) => (
                    <Button
                      ref={discountRef}
                      variant="subtle"
                      color="teal"
                      size={touch ? 'lg' : 'compact-sm'}
                      px={touch ? 'xs' : 4}
                      ml={touch ? -8 : -4}
                      leftSection={<IconDiscount size={16} stroke={1.75} />}
                      rightSection={hint(modKey('D'))}
                      onClick={toggle}
                    >
                      {billDiscount?.type === 'percent'
                        ? `${t('sell.billDiscount')} (${String(billDiscount.value)} %)`
                        : t('sell.billDiscount')}
                    </Button>
                  )}
                />
              }
            >
              {amounts && amounts.discountNpr > 0 && (
                <Text span size="sm" c={hs('successText')} className="hs-num">
                  −{formatNpr(amounts.discountNpr, { nepaliDigits })}
                </Text>
              )}
            </Row>
            {amounts && amounts.vatNpr > 0 && (
              <Row
                label={
                  vat.mode === 'included'
                    ? t('sell.vatIncluded', { rate: vatRate })
                    : t('sell.vatAdded', { rate: vatRate })
                }
              >
                <MoneyText value={amounts.vatNpr} size="sm" />
              </Row>
            )}
            <Group justify="space-between" align="baseline" mt={4} wrap="nowrap">
              <Text fw={600}>{t('sell.total')}</Text>
              <MoneyText value={amounts?.totalNpr ?? 0} className={classes.grandTotal} />
            </Group>
          </Stack>
        )}

        {bill.problem && (
          <Text size="sm" c={hs('dangerText')} mb="xs" role="alert">
            {t(`sell.billProblem_${bill.problem}`)}
          </Text>
        )}

        <Group gap="xs" mb="xs" grow>
          <Button
            variant="default"
            disabled={lines.length === 0}
            onClick={onHold}
            rightSection={hint('F8')}
          >
            {t('sell.hold')}
          </Button>
          <Popover opened={confirmClear} onChange={setConfirmClear} withArrow trapFocus>
            <Popover.Target>
              <Button
                variant="default"
                disabled={lines.length === 0}
                onClick={() => {
                  setConfirmClear((o) => !o);
                }}
              >
                {t('sell.clear')}
              </Button>
            </Popover.Target>
            <Popover.Dropdown>
              <Text size="sm" mb="sm">
                {t('sell.clearConfirm')}
              </Text>
              <Group justify="flex-end" gap="xs">
                <Button
                  variant="default"
                  data-autofocus
                  onClick={() => {
                    setConfirmClear(false);
                  }}
                >
                  {t('sell.keep')}
                </Button>
                <Button
                  color="maroon.6"
                  onClick={() => {
                    clear();
                    setConfirmClear(false);
                  }}
                >
                  {t('sell.clearYes')}
                </Button>
              </Group>
            </Popover.Dropdown>
          </Popover>
        </Group>

        <Button
          fullWidth
          size="xl"
          disabled={lines.length === 0 || amounts === null}
          onClick={onPay}
          rightSection={hint('F4')}
        >
          <Group gap="xs" wrap="nowrap">
            {t('sell.pay')}
            {amounts && (
              <span className="hs-num">{formatNpr(amounts.totalNpr, { nepaliDigits })}</span>
            )}
          </Group>
        </Button>
      </div>
    </section>
  );
}

/** How long a removed line can be put back. */
export const UNDO_MS = 5_000;

/** "Removed Kurtha A-12. Undo" for five seconds after a line is removed (plan §12.5 rule 6). */
function RemovedStrip({ touch }: { touch: boolean }) {
  const { t, i18n } = useTranslation();
  const removed = useCart((s) => s.removed);
  const undoRemove = useCart((s) => s.undoRemove);
  const forgetRemoved = useCart((s) => s.forgetRemoved);
  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(forgetRemoved, Math.max(removed.at + UNDO_MS - Date.now(), 0));
    return () => {
      clearTimeout(timer);
    };
  }, [removed, forgetRemoved]);
  useHotkeys(
    [
      [
        'mod+Z',
        () => {
          undoRemove();
        },
      ],
    ],
    [],
  );
  return (
    <div role="status">
      {removed && (
        <Group className={classes.removed} justify="space-between" wrap="nowrap" gap="xs" mb="sm">
          <Text size="sm" c={hs('text')} lineClamp={1}>
            {t('sell.removedLine', { name: localName(removed.line, i18n.language) })}
          </Text>
          <Button
            variant="subtle"
            color="teal"
            size={touch ? 'lg' : 'compact-sm'}
            leftSection={<IconArrowBackUp size={16} stroke={1.75} />}
            rightSection={touch ? null : <Kbd size="xs">{modKey('Z')}</Kbd>}
            onClick={undoRemove}
          >
            {t('sell.undo')}
          </Button>
        </Group>
      )}
    </div>
  );
}

function Row({ label, children }: { label: ReactNode; children?: ReactNode }) {
  return (
    <Group justify="space-between" wrap="nowrap">
      {typeof label === 'string' ? (
        <Text size="sm" c={hs('text2')}>
          {label}
        </Text>
      ) : (
        label
      )}
      {children}
    </Group>
  );
}
