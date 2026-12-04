import { Text, UnstyledButton } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import type { SyncProduct, SyncVariant } from '@/api/model';
import { hs } from '@/app/tokens';
import { localName } from '@/lib/local-name';
import { formatNpr, formatRupees } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import classes from './sell.module.css';
import { Thumb } from './Thumb';

interface ProductTileProps {
  product: SyncProduct;
  variants: SyncVariant[];
  stock: number;
  onPick: (product: SyncProduct) => void;
}

/** One product in the Sell catalog: a single big button (photo, name, code, price, stock). */
export function ProductTile({ product, variants, stock, onPick }: ProductTileProps) {
  const { t, i18n } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const prices = variants.map((v) => v.priceNpr);
  const min = Math.min(...prices);
  const max = Math.max(...prices);

  return (
    <UnstyledButton
      className={classes.tile}
      data-out={stock <= 0 || undefined}
      onClick={() => {
        onPick(product);
      }}
    >
      <Thumb src={product.thumbUrl} className={classes.photo} iconSize={32} />
      <div className={classes.tileBody}>
        <Text size="sm" fw={600} lineClamp={2} c={hs('text')}>
          {localName(product, i18n.language)}
        </Text>
        <Text size="xs" c={hs('text3')} lineClamp={1}>
          <span className="hs-num">{product.code}</span>
          {product.fabric && ` · ${product.fabric}`}
        </Text>
        <Text size="sm" fw={600} c={hs('text')} className={`hs-num ${classes.tileFoot ?? ''}`}>
          {formatNpr(min, { nepaliDigits })}
          {/* A range keeps one "NPR": NPR 1,000–1,200. */}
          {max !== min && `–${formatRupees(max, { nepaliDigits })}`}
        </Text>
        <Text size="xs" c={stock <= 0 ? hs('warningText') : hs('text2')}>
          {stock <= 0 ? t('sell.outOfStock') : t('sell.left', { count: stock })}
        </Text>
      </div>
    </UnstyledButton>
  );
}
