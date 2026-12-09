import { ActionIcon, Group, Kbd, NumberInput, Text, Tooltip } from '@mantine/core';
import { IconDiscount, IconMinus, IconPlus, IconTrash } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { MoneyText } from '@/components/ui/MoneyText';
import type { LineAmounts } from '@/lib/bill-maths';
import { localName } from '@/lib/local-name';
import { formatNpr } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import { type CartLine, MAX_QTY, useCart } from './cart-store';
import { DiscountPopover } from './DiscountPopover';
import classes from './sell.module.css';
import { Thumb } from './Thumb';

interface CartLineRowProps {
  line: CartLine;
  /** This line's amounts; null while the bill does not add up (a discount too large). */
  amounts: LineAmounts | null;
  onHand: number;
  /** Set when this line was just added: restarts the highlight. */
  flashAt: number | null;
  /** Touch mode: the stepper keeps the theme's 48 px targets. */
  touch: boolean;
  /** The line the + and − keys change: its stepper shows them. */
  keyTarget: boolean;
}

/** One line of the cart: what it is, how many, at what price, its discount, its total. */
export function CartLineRow({
  line,
  amounts,
  onHand,
  flashAt,
  touch,
  keyTarget,
}: CartLineRowProps) {
  const { t, i18n } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const setQty = useCart((s) => s.setQty);
  const remove = useCart((s) => s.remove);
  const setLineDiscount = useCart((s) => s.setLineDiscount);
  const rowRef = useRef<HTMLLIElement>(null);
  // What is being typed in the quantity box; null when it shows the cart's quantity.
  const [draft, setDraft] = useState<number | string | null>(null);

  // The line just added is brought into view, even at the bottom of a long cart.
  useEffect(() => {
    if (flashAt) rowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [flashAt]);

  const name = localName(line, i18n.language);
  const gross = line.unitPriceNpr * line.qty;
  const afterLineDiscount = amounts ? amounts.grossNpr - amounts.lineDiscountNpr : gross;
  // Off touch, the stepper buttons match the height of the quantity box between them.
  const stepSize = touch ? {} : { size: 'input-sm' as const };
  // Key hints are for keyboards: none in touch mode (rule 2).
  const keyHints = keyTarget && !touch;
  const commit = () => {
    if (typeof draft === 'number' && draft >= 1) setQty(line.variantId, draft);
    setDraft(null);
  };

  return (
    <li ref={rowRef} className={classes.line}>
      {flashAt && <span key={flashAt} className={classes.flash} aria-hidden />}
      <Thumb src={line.thumbUrl} className={classes.thumb} iconSize={20} />
      <div>
        <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
          <Text size="sm" fw={600} c={hs('text')}>
            {name}
          </Text>
          <MoneyText value={afterLineDiscount} size="sm" fw={600} c={hs('text')} />
        </Group>
        <Text size="xs" c={hs('text2')}>
          {line.size} · {line.colour} · <span className="hs-num">{line.code}</span> ·{' '}
          <MoneyText value={line.unitPriceNpr} size="xs" /> {t('sell.each')}
        </Text>

        <Group justify="space-between" mt={6} gap="xs" wrap="nowrap">
          <Group gap={4} wrap="nowrap">
            <Tooltip
              label={<KeyHint label={t('sell.less', { name })} keyName="−" />}
              disabled={!keyHints}
            >
              <ActionIcon
                {...stepSize}
                variant="default"
                aria-label={t('sell.less', { name })}
                disabled={line.qty <= 1}
                onClick={() => {
                  setQty(line.variantId, line.qty - 1);
                }}
              >
                <IconMinus size={16} stroke={1.75} />
              </ActionIcon>
            </Tooltip>
            <NumberInput
              className={classes.qty}
              aria-label={t('sell.qty', { name })}
              value={draft ?? line.qty}
              min={1}
              max={MAX_QTY}
              allowDecimal={false}
              allowNegative={false}
              clampBehavior="strict"
              hideControls
              onChange={setDraft}
              onBlur={commit}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commit();
              }}
            />
            <Tooltip
              label={<KeyHint label={t('sell.more', { name })} keyName="+" />}
              disabled={!keyHints}
            >
              <ActionIcon
                {...stepSize}
                variant="default"
                aria-label={t('sell.more', { name })}
                disabled={line.qty >= MAX_QTY}
                onClick={() => {
                  setQty(line.variantId, line.qty + 1);
                }}
              >
                <IconPlus size={16} stroke={1.75} />
              </ActionIcon>
            </Tooltip>
          </Group>
          <Group gap={4} wrap="nowrap">
            <DiscountPopover
              label={t('sell.lineDiscount', { name })}
              value={line.discount}
              base={gross}
              onChange={(discount) => {
                setLineDiscount(line.variantId, discount);
              }}
              target={(toggle) => (
                <Tooltip label={t('sell.lineDiscount', { name })}>
                  <ActionIcon
                    variant={line.discount ? 'light' : 'subtle'}
                    color="teal"
                    aria-label={t('sell.lineDiscount', { name })}
                    onClick={toggle}
                  >
                    <IconDiscount size={18} stroke={1.75} />
                  </ActionIcon>
                </Tooltip>
              )}
            />
            <Tooltip label={t('sell.remove', { name })}>
              <ActionIcon
                variant="subtle"
                color="maroon"
                aria-label={t('sell.remove', { name })}
                onClick={() => {
                  remove(line.variantId);
                }}
              >
                <IconTrash size={18} stroke={1.75} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Group>

        {(line.discount !== null || line.qty > onHand) && (
          <Group gap="sm" mt={4}>
            {line.discount && amounts && (
              <Text size="xs" c={hs('successText')}>
                {t('sell.discount')}{' '}
                <span className="hs-num">
                  −{formatNpr(amounts.lineDiscountNpr, { nepaliDigits })}
                  {line.discount.type === 'percent' && ` (${String(line.discount.value)} %)`}
                </span>
              </Text>
            )}
            {line.qty > onHand && (
              // P8: selling past the recorded stock is allowed; it is only pointed out.
              <Text size="xs" c={hs('warningText')}>
                {t('sell.stockNote', { count: onHand })}
              </Text>
            )}
          </Group>
        )}
      </div>
    </li>
  );
}

function KeyHint({ label, keyName }: { label: string; keyName: string }) {
  return (
    <Group gap={6} wrap="nowrap">
      {label}
      <Kbd size="xs">{keyName}</Kbd>
    </Group>
  );
}
