import { Card } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';

import { moduleByKey, type ModuleKey } from '../navigation';

/**
 * Honest placeholder for a module that is not built yet: says which build phase brings it, instead
 * of showing fake data. Each route file replaces this with the real screen when its phase arrives.
 */
export function ModulePlaceholder({ module }: { module: ModuleKey }) {
  const { t } = useTranslation();
  const { icon, phase } = moduleByKey(module);
  const name = t(`nav.${module}`);
  return (
    <>
      <PageHeader title={name} />
      <Card>
        <EmptyState
          icon={icon}
          title={t('placeholder.title', { module: name })}
          description={t('placeholder.body', { phase })}
        />
      </Card>
    </>
  );
}
