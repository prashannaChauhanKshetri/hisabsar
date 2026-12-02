import { Button, Tooltip } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { usePreferences } from '@/lib/preferences';

/**
 * EN/ने switch. The button shows the language you would switch *to*, labelled in that language,
 * so someone who cannot read the current language can still find their own.
 */
export function LanguageToggle() {
  const { t } = useTranslation();
  const language = usePreferences((s) => s.language);
  const setLanguage = usePreferences((s) => s.setLanguage);
  const next = language === 'en' ? 'ne' : 'en';

  return (
    <Tooltip label={t('language.switchTo')}>
      <Button
        variant="subtle"
        color="slate"
        lang={next}
        aria-label={t('language.switchTo')}
        onClick={() => {
          setLanguage(next);
        }}
      >
        {t('language.short')}
      </Button>
    </Tooltip>
  );
}
