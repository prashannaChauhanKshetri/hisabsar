import { Badge, Card, ColorSwatch, Group, Image, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconShirt, IconWorldWww } from '@tabler/icons-react';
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
  // The whole-product photo first, else the first colour's.
  const cover = product.photos.find((p) => !p.colour) ?? product.photos[0];
  const name = i18n.language === 'ne' && product.nameNe ? product.nameNe : product.name;

  return (
    <Card component="li">
      <Group justify="space-between" align="flex-start" wrap="wrap" gap="md">
        <Group gap="md" wrap="nowrap" align="flex-start" miw={0}>
          {/* Decorative: the name next to it says what it is (alt=""). */}
          {cover ? (
            <Image src={cover.thumbUrl} alt="" w="4rem" h="4rem" radius="md" fit="cover" />
          ) : (
            <ThemeIcon size="4rem" radius="md" variant="light" color="teal" aria-hidden>
              <IconShirt size={28} stroke={1.75} />
            </ThemeIcon>
          )}
          <Stack gap={4} miw={0}>
            <Text size="sm" c={hs('text3')}>
              <span className="hs-num">{product.code}</span>
              {product.fabric && ` · ${product.fabric}`}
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
              {product.showOnline && product.isActive && (
                <Badge
                  variant="outline"
                  color="teal"
                  tt="none"
                  leftSection={<IconWorldWww size={12} stroke={1.75} aria-hidden />}
                >
                  {t('products.online')}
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
        </Group>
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
