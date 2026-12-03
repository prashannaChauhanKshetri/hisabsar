import { Badge, Card, ColorSwatch, Group, Stack, Text } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import type { Option, Product } from '@/api/model';
import { hs } from '@/app/tokens';
import { MoneyText } from '@/components/ui/MoneyText';
import { RouterAnchor } from '@/components/ui/RouterLinks';

import classes from './products.module.css';
import { inShopOrder } from './variant-grid';

interface ProductCardProps {
  product: Product;
  categoryName: string | undefined;
  /** The shop's sizes and colours: their order, and each colour's swatch. */
  options: Option[];
}

/** One product in the list: what it is, what it comes in, what it costs, how many are left. */
export function ProductCard({ product, categoryName, options }: ProductCardProps) {
  const { t, i18n } = useTranslation();
  const prices = product.variants.map((v) => v.priceNpr);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const stock = product.variants.reduce((sum, v) => sum + v.onHand, 0);
  const sizeOptions = options.filter((o) => o.kind === 'size');
  const colourOptions = options.filter((o) => o.kind === 'colour');
  const sizes = inShopOrder(
    product.variants.map((v) => v.size),
    sizeOptions,
  );
  const colourNames = inShopOrder(
    product.variants.map((v) => v.colour),
    colourOptions,
  );
  const name = i18n.language === 'ne' && product.nameNe ? product.nameNe : product.name;

  return (
    <Card component="li">
      <Group justify="space-between" align="flex-start" wrap="wrap" gap="md">
        <Stack gap={4} miw={0}>
          <Text size="sm" c={hs('text3')} className="hs-num">
            {product.code}
          </Text>
          {/* The one link in the card; its ::after covers the whole card, so a tap anywhere opens it. */}
          <RouterAnchor
            to="/products/$productId"
            params={{ productId: product.id }}
            fw={600}
            c={hs('text')}
            underline="hover"
            className={classes.cardLink}
          >
            {name}
          </RouterAnchor>
          <Group gap="xs">
            {!product.isActive && (
              <Badge
                variant="outline"
                tt="none"
                styles={{ root: { color: hs('text2'), borderColor: hs('controlBorder') } }}
              >
                {t('products.notOnSale')}
              </Badge>
            )}
            {categoryName && (
              <Badge variant="light" color="teal" tt="none">
                {categoryName}
              </Badge>
            )}
            {sizes.length > 0 && (
              <Text size="sm" c={hs('text2')}>
                {sizes.join(' · ')}
              </Text>
            )}
            {colourNames.map((colour) => {
              const hex = colourOptions.find((o) => o.value === colour)?.hex;
              return hex ? (
                <ColorSwatch
                  key={colour}
                  color={hex}
                  size={16}
                  title={colour}
                  role="img"
                  aria-label={colour}
                />
              ) : (
                <Text key={colour} size="sm" c={hs('text2')}>
                  {colour}
                </Text>
              );
            })}
          </Group>
        </Stack>
        <Stack gap={4} className={classes.side}>
          <Group gap={4}>
            <MoneyText value={min} fw={600} />
            {max !== min && (
              <>
                <Text span>–</Text>
                <MoneyText value={max} fw={600} />
              </>
            )}
          </Group>
          <Text size="sm" c={stock <= 0 ? hs('warningText') : hs('text2')}>
            {t('products.inStock', { count: stock })} ·{' '}
            {t('products.variants', { count: product.variants.length })}
          </Text>
        </Stack>
      </Group>
    </Card>
  );
}
