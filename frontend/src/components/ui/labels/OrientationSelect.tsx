import { Select } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { type PrintOrientation, useLabelPresets } from './presets';

/**
 * Device-level print orientation for thermal label printers (`normal` keeps Chrome's Layout
 * unlocked so the printer driver's paper size controls direction; `rotate90` rotates 90° for
 * drivers that only feed vertically).
 */
export function OrientationSelect() {
  const { t } = useTranslation();
  const printOrientation = useLabelPresets((s) => s.printOrientation);
  const setPrintOrientation = useLabelPresets((s) => s.setPrintOrientation);

  return (
    <Select
      label={t('labels.orientation')}
      allowDeselect={false}
      data={[
        { value: 'normal', label: t('labels.orientationNormal') },
        { value: 'rotate90', label: t('labels.orientationRotate90') },
      ]}
      value={printOrientation}
      onChange={(value) => {
        if (value === 'normal' || value === 'rotate90') {
          setPrintOrientation(value satisfies PrintOrientation);
        }
      }}
    />
  );
}
