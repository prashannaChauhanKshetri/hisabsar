import { Button, Card, Group, Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPlus } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useProductsAddVariants } from '@/api/hisabsar';
import type { Option, Product } from '@/api/model';
import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyInput } from '@/components/ui/MoneyInput';

import { productSaved } from './api';
import { OptionPicker } from './OptionPicker';
import {
  type Cell,
  cellKey,
  cellsMissingPrice,
  fillPrice,
  gridPairs,
  inShopOrder,
  newPairs,
  toVariants,
} from './variant-grid';
import { VariantGrid } from './VariantGrid';

interface AddVariantsPanelProps {
  product: Product;
  options: Option[];
  canSeeCost: boolean;
}

/**
 * New sizes or colours for an existing design (a new colour arrived, say). The same grid as
 * "Add product", with the combinations the product already has marked and left alone.
 */
export function AddVariantsPanel({ product, options, canSeeCost }: AddVariantsPanelProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Group>
        <Button
          variant="default"
          leftSection={<IconPlus size={18} stroke={1.75} />}
          onClick={() => {
            setOpen(true);
          }}
        >
          {t('products.addVariants')}
        </Button>
      </Group>
    );
  }
  return (
    <AddVariantsForm
      product={product}
      options={options}
      canSeeCost={canSeeCost}
      onDone={() => {
        setOpen(false);
      }}
    />
  );
}

function AddVariantsForm({
  product,
  options,
  canSeeCost,
  onDone,
}: AddVariantsPanelProps & { onDone: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const add = useProductsAddVariants();
  const existing = new Set(product.variants.map((v) => cellKey(v.size, v.colour)));
  // Start from what the product has, so only the new picks add cells.
  const [sizes, setSizes] = useState(() =>
    inShopOrder(
      product.variants.map((v) => v.size),
      options.filter((o) => o.kind === 'size'),
    ),
  );
  const [colours, setColours] = useState(() =>
    inShopOrder(
      product.variants.map((v) => v.colour),
      options.filter((o) => o.kind === 'colour'),
    ),
  );
  const [cells, setCells] = useState<Record<string, Cell>>({});
  const [samePrice, setSamePrice] = useState<number | null>(null);
  const [cost, setCost] = useState<number | null>(null);

  const pairs = newPairs(gridPairs(sizes, colours), existing);
  const missing = cellsMissingPrice(cells, pairs);

  const save = () => {
    add.mutate(
      {
        productId: product.id,
        data: { variants: toVariants(cells, pairs, canSeeCost ? cost : null) },
      },
      {
        onSuccess: (saved) => {
          productSaved(queryClient, saved);
          notifications.show({ message: t('products.variantsAdded'), withCloseButton: false });
          onDone();
        },
      },
    );
  };

  return (
    <Card>
      <Title order={3} size="h4">
        {t('products.addVariants')}
      </Title>
      <Text size="sm" c={hs('text2')} mb="md">
        {t('products.addVariantsHelp')}
      </Text>
      <Stack gap="lg">
        <OptionPicker
          kind="size"
          label={t('products.sizes')}
          addLabel={t('products.addSize')}
          value={sizes}
          onChange={setSizes}
        />
        <OptionPicker
          kind="colour"
          label={t('products.colours')}
          addLabel={t('products.addColour')}
          value={colours}
          onChange={setColours}
        />
        {pairs.length > 0 && (
          <>
            <Group align="flex-end" gap="sm" wrap="wrap">
              <MoneyInput
                w="12rem"
                label={t('products.samePrice')}
                value={samePrice}
                onChange={setSamePrice}
              />
              <Button
                variant="default"
                disabled={samePrice == null}
                onClick={() => {
                  if (samePrice != null) setCells((c) => fillPrice(c, pairs, samePrice));
                }}
              >
                {t('products.applyPrice')}
              </Button>
              {canSeeCost && (
                <MoneyInput w="12rem" label={t('products.cost')} value={cost} onChange={setCost} />
              )}
            </Group>
            <VariantGrid
              sizes={sizes}
              colours={colours}
              cells={cells}
              existing={existing}
              onChange={(key, cell) => {
                setCells((c) => ({ ...c, [key]: cell }));
              }}
            />
          </>
        )}
        {add.error && <ErrorAlert>{t(`errors.${add.error.code}`)}</ErrorAlert>}
        <Group justify="flex-end" gap="sm">
          {pairs.length === 0 ? (
            <Text size="sm" c={hs('text2')} role="status">
              {t('products.nothingNew')}
            </Text>
          ) : (
            missing > 0 && (
              <Text size="sm" c={hs('warningText')} role="status">
                {t('products.missingPrices', { count: missing })}
              </Text>
            )
          )}
          <Button variant="default" onClick={onDone}>
            {t('products.cancel')}
          </Button>
          <Button
            onClick={save}
            disabled={pairs.length === 0 || missing > 0}
            loading={add.isPending}
          >
            {t('products.saveVariants')}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
