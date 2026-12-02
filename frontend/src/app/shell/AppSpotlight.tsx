import { Spotlight } from '@mantine/spotlight';
import { IconSearch } from '@tabler/icons-react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { modules } from '../navigation';

/**
 * Ctrl+K / ⌘K command palette (plan §12.5 rule 2). Phase 0: jump to any module. Later phases add
 * product, bill and customer search here.
 */
export function AppSpotlight() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <Spotlight
      shortcut={['mod + K']}
      actions={modules.map(({ key, to, icon: Icon }) => ({
        id: key,
        label: t(`nav.${key}`),
        leftSection: <Icon size={20} stroke={1.75} aria-hidden />,
        onClick: () => {
          void navigate({ to });
        },
      }))}
      nothingFound={t('search.nothingFound')}
      highlightQuery
      // Plain dim overlay: the design rules forbid blur/glass effects (plan §12.4).
      overlayProps={{ blur: 0, backgroundOpacity: 0.45 }}
      searchProps={{
        leftSection: <IconSearch size={18} stroke={1.75} aria-hidden />,
        placeholder: t('search.placeholder'),
        'aria-label': t('search.open'),
      }}
    />
  );
}
