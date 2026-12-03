import {
  Button,
  Checkbox,
  Fieldset,
  Group,
  Modal,
  NumberInput,
  SimpleGrid,
  Stack,
  TextInput,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { useTranslation } from 'react-i18next';

import { LIMITS, type LabelFields, type LabelPreset } from './presets';

interface PresetDialogProps {
  /** The custom size to edit, or a starting point for a new one. */
  preset: LabelPreset;
  isNew: boolean;
  onSave: (preset: LabelPreset) => void;
  onClose: () => void;
}

const FIELD_LABELS = {
  shop: 'labels.fieldShop',
  name: 'labels.fieldName',
  sizeColour: 'labels.fieldSizeColour',
  price: 'labels.fieldPrice',
  code: 'labels.fieldCode',
} as const satisfies Record<keyof LabelFields, string>;

/** A custom label size, in mm, and what each label shows. Saved on this device. */
export function PresetDialog({ preset, isNew, onSave, onClose }: PresetDialogProps) {
  const { t } = useTranslation();
  const form = useForm({
    initialValues: preset,
    validate: { name: (v) => (v.trim() ? null : t('labels.nameRequired')) },
  });
  const range = (key: keyof typeof LIMITS) => ({ min: LIMITS[key].min, max: LIMITS[key].max });

  return (
    <Modal
      opened
      onClose={onClose}
      title={t(isNew ? 'labels.newSize' : 'labels.editSize')}
      closeButtonProps={{ 'aria-label': t('app.close') }}
    >
      <form
        onSubmit={form.onSubmit((values) => {
          onSave({ ...values, name: values.name.trim() });
        })}
        noValidate
      >
        <Stack gap="md">
          <TextInput
            required
            label={t('labels.presetName')}
            data-autofocus
            {...form.getInputProps('name')}
          />
          <SimpleGrid cols={2}>
            <NumberInput
              hideControls
              label={t('labels.width')}
              {...range('widthMm')}
              decimalScale={1}
              clampBehavior="strict"
              {...form.getInputProps('widthMm')}
            />
            <NumberInput
              hideControls
              label={t('labels.height')}
              {...range('heightMm')}
              decimalScale={1}
              clampBehavior="strict"
              {...form.getInputProps('heightMm')}
            />
            <NumberInput
              hideControls
              label={t('labels.columns')}
              description={t('labels.columnsHelp')}
              // Help below the box, so this box lines up with the gap box next to it.
              inputWrapperOrder={['label', 'input', 'description']}
              {...range('columns')}
              allowDecimal={false}
              clampBehavior="strict"
              {...form.getInputProps('columns')}
            />
            <NumberInput
              hideControls
              label={t('labels.gap')}
              {...range('gapMm')}
              decimalScale={1}
              clampBehavior="strict"
              disabled={form.values.columns <= 1}
              {...form.getInputProps('gapMm')}
            />
          </SimpleGrid>
          <Fieldset variant="unstyled" legend={t('labels.fields')}>
            <Stack gap="xs" mt="xs">
              {(Object.keys(FIELD_LABELS) as (keyof LabelFields)[]).map((field) => (
                <Checkbox
                  key={field}
                  label={t(FIELD_LABELS[field])}
                  {...form.getInputProps(`fields.${field}`, { type: 'checkbox' })}
                />
              ))}
            </Stack>
          </Fieldset>
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose}>
              {t('labels.cancel')}
            </Button>
            <Button type="submit">{t('labels.save')}</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
