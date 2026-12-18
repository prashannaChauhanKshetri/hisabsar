import {
  ActionIcon,
  Alert,
  Button,
  Card,
  Grid,
  Group,
  Select,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import {
  IconAlertTriangle,
  IconPencil,
  IconPlus,
  IconPrinter,
  IconTrash,
} from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { PageHeader } from '@/components/ui/PageHeader';

import { ItemPicker, type PickedItem } from './ItemPicker';
import { Label } from '@/components/ui/labels/Label';
import classes from '@/components/ui/labels/labels.module.css';
import { OrientationSelect } from '@/components/ui/labels/OrientationSelect';
import {
  BUILT_IN_PRESETS,
  type LabelPreset,
  MIN_MODULE_MM,
  moduleWidthMm,
  useLabelPresets,
  usePresets,
} from '@/components/ui/labels/presets';
import { SAMPLE_LABEL, useLabelPrint } from '@/components/ui/labels/use-label-print';
import { PresetDialog } from './PresetDialog';
import { PrintQueue } from './PrintQueue';
import { addLines, expand, type QueueLine, totalLabels } from './queue';

interface LabelsScreenProps {
  /** Printed on each label when the size includes "Shop name". */
  shopName: string;
  /** Labels to start with, e.g. one per piece of a purchase, and where they came from. */
  start?: { lines: QueueLine[]; from: string };
}

/**
 * Price tags with a barcode: choose variants, set how many of each, pick the label size, print.
 * Everything here works offline except finding products; sizes are saved on this device.
 */
export function LabelsScreen({ shopName, start }: LabelsScreenProps) {
  const { t } = useTranslation();
  const [queue, setQueue] = useState<QueueLine[]>(start?.lines ?? []);
  const [editing, setEditing] = useState<{ preset: LabelPreset; isNew: boolean } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const { all, selected } = usePresets();
  const select = useLabelPresets((s) => s.select);
  const savePreset = useLabelPresets((s) => s.save);
  const removePreset = useLabelPresets((s) => s.remove);

  const total = totalLabels(queue);
  const isBuiltIn = BUILT_IN_PRESETS.some((p) => p.id === selected.id);
  const first = queue[0]?.item ?? SAMPLE_LABEL;
  // The longest barcode on the list has the thinnest bars; warn before printing unscannable tags.
  const thinnest = Math.min(
    ...[first, ...queue.map((l) => l.item)].map((item) => moduleWidthMm(selected, item.barcode)),
  );

  const { print, sheet } = useLabelPrint(selected, shopName);

  useHotkeys([
    ['/', () => searchRef.current?.focus()],
    [
      'mod+P',
      () => {
        print(expand(queue));
      },
    ],
  ]);

  return (
    <>
      <PageHeader title={t('labels.title')} />
      {start && (
        <Text c={hs('text2')} mt="-sm" mb="md">
          {t('labels.from', { from: start.from })}
        </Text>
      )}
      <Grid gap="lg">
        <Grid.Col span={{ base: 12, xl: 7 }}>
          <ItemPicker
            queued={new Set(queue.map((l) => l.item.variantId))}
            onAdd={(picked: PickedItem[]) => {
              setQueue((q) => addLines(q, picked));
            }}
            searchRef={searchRef}
          />
        </Grid.Col>

        <Grid.Col span={{ base: 12, xl: 5 }}>
          <Stack gap="lg">
            <Card>
              <Title order={3} size="h4" mb="sm">
                {t('labels.queue')}
              </Title>
              <PrintQueue queue={queue} onChange={setQueue} />
            </Card>

            <Card>
              <Stack gap="md">
                <Group gap="xs" align="flex-end" wrap="nowrap">
                  <Select
                    flex={1}
                    label={t('labels.size')}
                    allowDeselect={false}
                    data={all.map((p) => ({ value: p.id, label: p.name }))}
                    value={selected.id}
                    onChange={(id) => {
                      if (id) select(id);
                    }}
                  />
                  <ActionIcon
                    variant="default"
                    aria-label={t('labels.newSize')}
                    onClick={() => {
                      setEditing({
                        preset: { ...selected, id: crypto.randomUUID(), name: '' },
                        isNew: true,
                      });
                    }}
                  >
                    <IconPlus size={18} stroke={1.75} />
                  </ActionIcon>
                  {!isBuiltIn && (
                    <>
                      <ActionIcon
                        variant="default"
                        aria-label={t('labels.editSize')}
                        onClick={() => {
                          setEditing({ preset: selected, isNew: false });
                        }}
                      >
                        <IconPencil size={18} stroke={1.75} />
                      </ActionIcon>
                      <ActionIcon
                        variant="default"
                        aria-label={t('labels.deleteSize')}
                        onClick={() => {
                          removePreset(selected.id);
                        }}
                      >
                        <IconTrash size={18} stroke={1.75} />
                      </ActionIcon>
                    </>
                  )}
                </Group>

                {thinnest < MIN_MODULE_MM && (
                  <Alert
                    variant="outline"
                    icon={<IconAlertTriangle stroke={1.75} aria-hidden />}
                    styles={{
                      root: { borderColor: hs('warning'), background: hs('surface2') },
                      message: { color: hs('warningText') },
                      icon: { color: hs('warningText') },
                    }}
                  >
                    {t('labels.tooSmall', { mm: thinnest.toFixed(2) })}
                  </Alert>
                )}

                <div>
                  <Text fw={600} size="sm">
                    {t('labels.preview')}
                  </Text>
                  <Text size="sm" c={hs('text2')} mb="xs">
                    {t('labels.previewHelp')}
                  </Text>
                  <div className={classes.preview}>
                    <div className={classes.paper}>
                      <Label item={first} preset={selected} shopName={shopName} />
                    </div>
                  </div>
                </div>

                <OrientationSelect />
                <Text size="sm" c={hs('text2')}>
                  {t('labels.printerHelp')}
                </Text>
                <Group justify="flex-end" gap="sm">
                  <Button
                    variant="default"
                    onClick={() => {
                      print([first]);
                    }}
                  >
                    {t('labels.printTest')}
                  </Button>
                  <Button
                    leftSection={<IconPrinter size={18} stroke={1.75} />}
                    disabled={total === 0}
                    onClick={() => {
                      print(expand(queue));
                    }}
                  >
                    {t('labels.print', { count: total })}
                  </Button>
                </Group>
              </Stack>
            </Card>
          </Stack>
        </Grid.Col>
      </Grid>

      {sheet}
      {editing && (
        <PresetDialog
          preset={editing.preset}
          isNew={editing.isNew}
          onSave={(preset) => {
            savePreset(preset);
            setEditing(null);
          }}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
    </>
  );
}
