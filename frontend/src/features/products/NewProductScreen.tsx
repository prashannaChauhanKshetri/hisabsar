import { Button, Card, Group, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { IconArrowLeft } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getProductsListQueryKey, useProductsCreate } from '@/api/hisabsar';
import { hs } from '@/app/tokens';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { MoneyInput } from '@/components/ui/MoneyInput';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterActionIcon, RouterButton } from '@/components/ui/RouterLinks';

import { CategorySelect } from './CategorySelect';
import { FabricInput } from './FabricInput';
import { OptionPicker } from './OptionPicker';
import { VariantGrid } from './VariantGrid';
import { type Cell, cellsMissingPrice, fillPrice, gridPairs, toVariants } from './variant-grid';

interface NewProductScreenProps {
  /** `cost_price.view`: decided by the route from the session, so this feature stays independent. */
  canSeeCost: boolean;
}

/** New product: details, then sizes × colours, then one price and opening stock per cell. */
export function NewProductScreen({ canSeeCost }: NewProductScreenProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useProductsCreate();
  const form = useForm({
    initialValues: {
      code: '',
      name: '',
      nameNe: '',
      categoryId: null as string | null,
      fabric: '',
    },
    validate: {
      code: (v) => (v.trim() ? null : t('products.codeRequired')),
      name: (v) => (v.trim() ? null : t('products.nameRequired')),
    },
  });
  const [sizes, setSizes] = useState<string[]>([]);
  const [colours, setColours] = useState<string[]>([]);
  const [cells, setCells] = useState<Record<string, Cell>>({});
  const [samePrice, setSamePrice] = useState<number | null>(null);
  const [cost, setCost] = useState<number | null>(null);

  const pairs = gridPairs(sizes, colours);
  const missing = cellsMissingPrice(cells, pairs);

  const submit = form.onSubmit((values) => {
    create.mutate(
      {
        data: {
          code: values.code.trim(),
          name: values.name.trim(),
          nameNe: values.nameNe.trim(),
          categoryId: values.categoryId,
          fabric: values.fabric.trim(),
          variants: toVariants(cells, pairs, canSeeCost ? cost : null),
        },
      },
      {
        onSuccess: () => {
          void queryClient.invalidateQueries({ queryKey: getProductsListQueryKey() });
          // A short confirmation that closes by itself; Mantine's close "×" has no accessible name.
          notifications.show({ message: t('products.saved'), withCloseButton: false });
          void navigate({ to: '/products' });
        },
        onError: (error) => {
          // The design code is the one field the server can reject on its own (taken).
          if (error.code === 'product_code_taken') {
            form.setFieldError('code', t('errors.product_code_taken'));
          }
        },
      },
    );
  });
  const serverError =
    create.error && create.error.code !== 'product_code_taken' ? create.error.code : null;

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader
        title={t('products.newTitle')}
        breadcrumb={[t('products.title'), t('products.newTitle')]}
        back={
          <RouterActionIcon to="/products" variant="subtle" aria-label={t('products.title')}>
            <IconArrowLeft size={20} stroke={1.75} />
          </RouterActionIcon>
        }
      />
      <Stack gap="lg" maw="64rem">
        <Card>
          <Title order={3} size="h4" mb="md">
            {t('products.details')}
          </Title>
          <Stack gap="md">
            <SimpleGrid minColWidth="12rem" autoFlow="auto-fit">
              <TextInput
                required
                label={t('products.code')}
                description={t('products.codeHelp')}
                maxLength={20}
                data-autofocus
                {...form.getInputProps('code')}
              />
              <TextInput
                required
                label={t('products.name')}
                maxLength={120}
                {...form.getInputProps('name')}
              />
              <TextInput
                lang="ne"
                label={t('products.nameNe')}
                maxLength={120}
                {...form.getInputProps('nameNe')}
              />
            </SimpleGrid>
            <SimpleGrid minColWidth="12rem" autoFlow="auto-fit">
              <CategorySelect
                value={form.values.categoryId}
                onChange={(id) => {
                  form.setFieldValue('categoryId', id);
                }}
              />
              <FabricInput
                value={form.values.fabric}
                onChange={(fabric) => {
                  form.setFieldValue('fabric', fabric);
                }}
              />
            </SimpleGrid>
          </Stack>
        </Card>

        <Card>
          <Title order={3} size="h4">
            {t('products.sizesAndColours')}
          </Title>
          <Text size="sm" c={hs('text2')} mb="md">
            {t('products.sizesAndColoursHelp')}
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
          </Stack>
        </Card>

        <Card>
          <Title order={3} size="h4">
            {t('products.grid')}
          </Title>
          <Text size="sm" c={hs('text2')} mb="md">
            {t('products.gridHelp')}
          </Text>
          <Group align="flex-start" gap="sm" mb="md" wrap="wrap">
            <Group align="flex-end" gap="sm" wrap="nowrap">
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
            </Group>
            {canSeeCost && (
              <MoneyInput
                w="12rem"
                label={t('products.cost')}
                description={t('products.costHelp')}
                value={cost}
                onChange={setCost}
              />
            )}
          </Group>
          <VariantGrid
            sizes={sizes}
            colours={colours}
            cells={cells}
            onChange={(key, cell) => {
              setCells((c) => ({ ...c, [key]: cell }));
            }}
          />
        </Card>

        {serverError && <ErrorAlert>{t(`errors.${serverError}`)}</ErrorAlert>}
        <Group justify="flex-end" gap="sm">
          {missing > 0 && (
            <Text size="sm" c={hs('warningText')} role="status">
              {t('products.missingPrices', { count: missing })}
            </Text>
          )}
          <RouterButton to="/products" variant="default">
            {t('products.cancel')}
          </RouterButton>
          <Button type="submit" disabled={missing > 0} loading={create.isPending}>
            {t('products.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
