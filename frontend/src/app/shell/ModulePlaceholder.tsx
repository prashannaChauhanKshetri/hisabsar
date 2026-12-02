import { useTranslation } from 'react-i18next';

import { EmptyState } from '@/components/ui/EmptyState';

import { moduleByKey, type ModuleKey } from '../navigation';

/**
 * Honest placeholder for a module that is not built yet: says which build phase brings it, instead
 * of showing fake data. Each route file replaces this with the real screen when its phase arrives.
 */
export function ModulePlaceholder({ module }: { module: ModuleKey }) {
  const { t } = useTranslation();
  const { icon, phase } = moduleByKey(module);
  return (
    <EmptyState
      icon={icon}
      title={t('placeholder.title', { module: t(`nav.${module}`) })}
      description={t('placeholder.body', { phase })}
    />
  );
}
