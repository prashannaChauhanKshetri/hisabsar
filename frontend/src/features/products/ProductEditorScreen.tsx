import { Card, Skeleton, Stack, Tabs } from '@mantine/core';
import { IconArrowLeft, IconShirtOff } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { useOptionsList, useProductsRetrieve } from '@/api/hisabsar';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterActionIcon, RouterButton } from '@/components/ui/RouterLinks';

import { AddVariantsPanel } from './AddVariantsPanel';
import { ProductDetailsForm } from './ProductDetailsForm';
import { ProductPhotos } from './ProductPhotos';
import { type ProductPermissions, VariantsTable } from './VariantsTable';

interface ProductEditorScreenProps extends ProductPermissions {
  productId: string;
}

/** One product (plan §12.7.4): its details, and its sizes and colours with prices and history. */
export function ProductEditorScreen({ productId, ...permissions }: ProductEditorScreenProps) {
  const { t, i18n } = useTranslation();
  const product = useProductsRetrieve(productId);
  const options = useOptionsList();
  const back = (
    <RouterActionIcon to="/products" variant="subtle" aria-label={t('products.title')}>
      <IconArrowLeft size={20} stroke={1.75} />
    </RouterActionIcon>
  );

  if (product.isPending) {
    return (
      <Stack gap="md" aria-busy>
        <Skeleton h="3rem" w="20rem" />
        <Skeleton h="16rem" radius="lg" />
      </Stack>
    );
  }
  if (product.isError) {
    return (
      <>
        <PageHeader title={t('products.title')} back={back} />
        {product.error.code === 'not_found' ? (
          <Card>
            <EmptyState
              icon={IconShirtOff}
              title={t('errors.not_found')}
              description={t('products.notFound')}
              action={<RouterButton to="/products">{t('products.title')}</RouterButton>}
            />
          </Card>
        ) : (
          <ErrorAlert>{t(`errors.${product.error.code}`)}</ErrorAlert>
        )}
      </>
    );
  }

  const p = product.data;
  const name = i18n.language === 'ne' && p.nameNe ? p.nameNe : p.name;
  return (
    <>
      <PageHeader title={name} breadcrumb={[t('products.title'), p.code]} back={back} />
      <Tabs defaultValue="variants" keepMounted={false}>
        <Tabs.List mb="lg">
          <Tabs.Tab value="variants">{t('products.tabVariants')}</Tabs.Tab>
          <Tabs.Tab value="photos">{t('products.tabPhotos')}</Tabs.Tab>
          <Tabs.Tab value="details">{t('products.tabDetails')}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="variants">
          <Stack gap="lg">
            <Card>
              <VariantsTable product={p} options={options.data ?? []} {...permissions} />
            </Card>
            {permissions.canEdit && (
              <AddVariantsPanel
                product={p}
                options={options.data ?? []}
                canSeeCost={permissions.canSeeCost}
              />
            )}
          </Stack>
        </Tabs.Panel>
        <Tabs.Panel value="photos">
          <ProductPhotos product={p} options={options.data ?? []} canEdit={permissions.canEdit} />
        </Tabs.Panel>
        <Tabs.Panel value="details">
          {/* Keyed by the saved product, so the form restarts from the server's values. */}
          <ProductDetailsForm key={p.id} product={p} canEdit={permissions.canEdit} />
        </Tabs.Panel>
      </Tabs>
    </>
  );
}
