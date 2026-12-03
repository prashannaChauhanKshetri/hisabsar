import { Autocomplete } from '@mantine/core';
import { useTranslation } from 'react-i18next';

/**
 * What kurthas and sarees are commonly made of. Suggestions only: the shop can type any fabric.
 * Kept in English because that is how shops and customers in Nepal name them.
 */
const COMMON_FABRICS = [
  'Cotton',
  'Rayon',
  'Georgette',
  'Chiffon',
  'Silk',
  'Lawn',
  'Linen',
  'Crepe',
  'Khaddar',
  'Cambric',
  'Chanderi',
  'Muslin',
  'Organza',
  'Net',
  'Velvet',
];

interface FabricInputProps {
  value: string;
  onChange: (value: string) => void;
  readOnly?: boolean;
}

/** The cloth a design is made of: pick a common one or type your own. */
export function FabricInput({ value, onChange, readOnly = false }: FabricInputProps) {
  const { t } = useTranslation();
  return (
    <Autocomplete
      miw="12rem"
      label={t('products.fabric')}
      placeholder={t('products.fabricPlaceholder')}
      data={COMMON_FABRICS}
      maxLength={60}
      readOnly={readOnly}
      value={value}
      onChange={onChange}
    />
  );
}
