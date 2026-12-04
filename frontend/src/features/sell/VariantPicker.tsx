import { ColorSwatch, Group, Modal, Stack, Text, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useTranslation } from 'react-i18next';

import type { SyncOption, SyncProduct, SyncVariant } from '@/api/model';
import { hs } from '@/app/tokens';
import { MoneyText } from '@/components/ui/MoneyText';
import { localName } from '@/lib/local-name';
import { inShopOrder } from '@/lib/option-order';

import classes from './sell.module.css';

interface VariantPickerProps {
  product: SyncProduct | null;
  variants: SyncVariant[];
  sizes: SyncOption[];
  colours: SyncOption[];
  onHand: (variantId: string) => number;
  onPick: (variant: SyncVariant) => void;
  onClose: () => void;
}

/**
 * Size × colour grid for one product (plan §12.7.1): colours down, sizes across, the stock in each
 * cell. One tap adds that variant and closes. Out of stock cells can still be sold (P8).
 */
export function VariantPicker({
  product,
  variants,
  sizes,
  colours,
  onHand,
  onPick,
  onClose,
}: VariantPickerProps) {
  const { t, i18n } = useTranslation();
  const phone = useMediaQuery('(max-width: 36em)');
  const sizeNames = inShopOrder(
    variants.map((v) => v.size),
    sizes,
  );
  const colourNames = inShopOrder(
    variants.map((v) => v.colour),
    colours,
  );
  // The price goes in every cell only when it differs between them.
  const onePrice = new Set(variants.map((v) => v.priceNpr)).size === 1;
  const variantAt = (size: string, colour: string) =>
    variants.find((v) => v.size === size && v.colour === colour);

  return (
    <Modal
      opened={product !== null}
      onClose={onClose}
      fullScreen={phone}
      size="auto"
      // Focus goes back to the search box, where the next scan lands (the screen decides).
      returnFocus={false}
      closeButtonProps={{ 'aria-label': t('app.close') }}
      title={
        product && (
          <Stack gap={0}>
            <Text fw={600}>{localName(product, i18n.language)}</Text>
            <Text size="sm" c={hs('text3')}>
              <span className="hs-num">{product.code}</span>
              {product.fabric && ` · ${product.fabric}`}
              {onePrice && variants[0] && (
                <>
                  {' · '}
                  <MoneyText value={variants[0].priceNpr} size="sm" c={hs('text3')} />
                </>
              )}
            </Text>
          </Stack>
        )
      }
    >
      <Text size="sm" c={hs('text2')} mb="xs">
        {t('sell.pickHelp')}
      </Text>
      <div className={classes.gridScroll}>
        <table className={classes.grid}>
          <thead>
            <tr>
              <td />
              {sizeNames.map((size) => (
                <th key={size} scope="col">
                  {size}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {colourNames.map((colour) => {
              const hex = colours.find((o) => o.value === colour)?.hex;
              return (
                <tr key={colour}>
                  <th scope="row">
                    <Group gap="xs" wrap="nowrap">
                      {hex && (
                        <ColorSwatch
                          color={hex}
                          size={14}
                          withShadow={false}
                          className={classes.swatch}
                          aria-hidden
                        />
                      )}
                      {colour}
                    </Group>
                  </th>
                  {sizeNames.map((size) => {
                    const variant = variantAt(size, colour);
                    if (!variant)
                      return (
                        <td key={size}>
                          <span className={classes.missing} aria-hidden>
                            –
                          </span>
                        </td>
                      );
                    const stock = onHand(variant.id);
                    return (
                      <td key={size}>
                        <UnstyledButton
                          className={classes.cell}
                          data-out={stock <= 0 || undefined}
                          aria-label={t('sell.pickVariant', { size, colour, count: stock })}
                          onClick={() => {
                            onPick(variant);
                          }}
                        >
                          <Text
                            span
                            size="sm"
                            fw={600}
                            className="hs-num"
                            c={stock <= 0 ? hs('warningText') : hs('text')}
                          >
                            {t('sell.left', { count: stock })}
                          </Text>
                          {!onePrice && (
                            <MoneyText value={variant.priceNpr} size="xs" c={hs('text2')} />
                          )}
                        </UnstyledButton>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}
