import { useComputedColorScheme } from '@mantine/core';
import { useTranslation } from 'react-i18next';

interface BrandLogoProps {
  /** Height in px; the width follows the logo's proportions. */
  height: number;
  /** `onDark` for the teal sidebar: always the cream logo, in both colour schemes. */
  surface?: 'page' | 'onDark';
}

/**
 * The Hisabsar logo, side by side (docs/frontend/brand.md). On a page surface it follows the colour
 * scheme: the teal logo in light mode, the cream one in dark mode.
 */
export function BrandLogo({ height, surface = 'page' }: BrandLogoProps) {
  const { t } = useTranslation();
  const scheme = useComputedColorScheme('light');
  const reversed = surface === 'onDark' || scheme === 'dark';
  return (
    <img
      src={reversed ? '/brand/logo-horizontal-reversed.svg' : '/brand/logo-horizontal.svg'}
      alt={t('app.name')}
      height={height}
      style={{ display: 'block', width: 'auto', height, alignSelf: 'flex-start' }}
      draggable={false}
    />
  );
}
