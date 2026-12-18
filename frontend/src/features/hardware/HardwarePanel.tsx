import { Badge, Button, Card, Group, Select, Stack, Text, TextInput, Title } from '@mantine/core';
import { IconAlertTriangle, IconBarcode, IconCircleCheck, IconPrinter } from '@tabler/icons-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useShopRetrieve } from '@/api/hisabsar';
import type { Shop, SyncProduct, SyncVariant } from '@/api/model';
import { hs } from '@/app/tokens';
import { BillPaper } from '@/components/ui/BillPrint';
import { Label } from '@/components/ui/labels/Label';
import { OrientationSelect } from '@/components/ui/labels/OrientationSelect';
import { useLabelPresets, usePresets } from '@/components/ui/labels/presets';
import { SAMPLE_LABEL, useLabelPrint } from '@/components/ui/labels/use-label-print';
import { ScanDialog, type ScanResult } from '@/components/ui/scan/ScanDialog';
import { useBillPrint } from '@/components/ui/use-bill-print';
import { localName } from '@/lib/local-name';
import { formatNpr } from '@/lib/money';
import { deviceDb } from '@/lib/offline/db';

import classes from './hardware.module.css';
import { type ScanSource, sourceOf } from './scanner';
import { testBill } from './test-bill';

/**
 * Settings → Hardware test (plan §12.7.12): check the scanner, the bill printer and the label printer
 * before the shop opens. Nothing here is saved or numbered.
 */
export function HardwarePanel() {
  // The device's own copy, which Sell prints from; the server's while the device has none yet.
  const local = useLiveQuery(() => deviceDb.shop());
  const remote = useShopRetrieve({ query: { enabled: local === undefined } });
  const shop = local ?? remote.data;
  return (
    <Stack gap="lg">
      <ScanTest />
      <BillTest shop={shop} />
      <LabelTest shopName={shop?.name ?? ''} />
    </Stack>
  );
}

interface Scanned {
  code: string;
  source: ScanSource;
  variant?: SyncVariant;
  product?: SyncProduct;
}

function ScanTest() {
  const { t, i18n } = useTranslation();
  const [value, setValue] = useState('');
  const [scanned, setScanned] = useState<Scanned | null>(null);
  const [camera, setCamera] = useState(false);
  const keyTimes = useRef<number[]>([]);
  // The same copy of the catalog Sell finds tags in: this test works with no network too.
  const catalog = useLiveQuery(async () => {
    const [variants, products] = await Promise.all([
      deviceDb.variants.toArray(),
      deviceDb.products.toArray(),
    ]);
    return { variants, products };
  });
  const lookup = useMemo(() => {
    const byBarcode = new Map(catalog?.variants.map((v) => [v.barcode, v]));
    const byId = new Map(catalog?.products.map((p) => [p.id, p]));
    return (code: string, source: ScanSource): Scanned => {
      const variant = byBarcode.get(code);
      const product = variant ? byId.get(variant.productId) : undefined;
      return { code, source, ...(variant && product ? { variant, product } : {}) };
    };
  }, [catalog]);
  const noCatalog = catalog?.variants.length === 0;

  const describe = (found: Scanned) =>
    found.variant && found.product
      ? [
          localName(found.product, i18n.language),
          found.variant.size,
          found.variant.colour,
          formatNpr(found.variant.priceNpr),
        ]
          .filter(Boolean)
          .join(' · ')
      : t('hardware.notInCatalog', { code: found.code });

  const submit = () => {
    const code = value.trim();
    if (code) setScanned(lookup(code, sourceOf(keyTimes.current)));
    keyTimes.current = [];
    setValue('');
  };

  const fromCamera = (code: string): ScanResult => {
    const found = lookup(code, 'camera');
    setScanned(found);
    return { ok: Boolean(found.variant), message: describe(found) };
  };

  return (
    <Card>
      <Stack gap="sm">
        <Title order={4}>{t('hardware.scanTitle')}</Title>
        <Text size="sm" c={hs('text2')}>
          {t('hardware.scanHelp')}
        </Text>
        <Group gap="sm" align="flex-end" wrap="nowrap">
          <TextInput
            flex={1}
            label={t('hardware.scanBox')}
            value={value}
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            onChange={(event) => {
              setValue(event.currentTarget.value);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                submit();
              } else if (event.key.length === 1) {
                if (value === '') keyTimes.current = [];
                keyTimes.current.push(event.timeStamp);
              }
            }}
          />
          <Button
            variant="default"
            leftSection={<IconBarcode size={20} stroke={1.75} />}
            onClick={() => {
              setCamera(true);
            }}
          >
            {t('hardware.camera')}
          </Button>
        </Group>
        {noCatalog && (
          <Text size="sm" c={hs('warningText')}>
            {t('hardware.noCatalog')}
          </Text>
        )}
        {scanned && (
          <div className={classes.result} role="status">
            <Group gap="xs" wrap="nowrap" align="flex-start">
              {scanned.variant ? (
                <IconCircleCheck size={22} stroke={1.75} color={hs('successText')} aria-hidden />
              ) : (
                <IconAlertTriangle size={22} stroke={1.75} color={hs('warningText')} aria-hidden />
              )}
              <Stack gap={2}>
                <Group gap="xs">
                  <Text fw={600} className="hs-num" translate="no">
                    {scanned.code}
                  </Text>
                  <Badge variant="light" color="sage">
                    {t(`hardware.source_${scanned.source}`)}
                  </Badge>
                </Group>
                <Text size="sm">{describe(scanned)}</Text>
                {scanned.source === 'typed' && (
                  <Text size="sm" c={hs('text2')}>
                    {t('hardware.typedHelp')}
                  </Text>
                )}
              </Stack>
            </Group>
          </div>
        )}
      </Stack>
      <ScanDialog
        opened={camera}
        onClose={() => {
          setCamera(false);
        }}
        onScan={fromCamera}
      />
    </Card>
  );
}

function BillTest({ shop }: { shop: Shop | undefined }) {
  const { t } = useTranslation();
  const { print, sheet } = useBillPrint(shop);
  const bill = useMemo(() => (shop ? testBill(shop, new Date()) : null), [shop]);
  return (
    <Card>
      <Stack gap="sm">
        <Title order={4}>{t('hardware.billTitle')}</Title>
        <Text size="sm" c={hs('text2')}>
          {t('hardware.billHelp')}
        </Text>
        {bill && shop && (
          <div className={classes.paper}>
            <BillPaper bill={bill} shop={shop} />
          </div>
        )}
        <Group justify="flex-end">
          <Button
            variant="default"
            leftSection={<IconPrinter size={18} stroke={1.75} />}
            disabled={!bill}
            onClick={() => {
              if (bill) void print(bill);
            }}
          >
            {t('hardware.printBill')}
          </Button>
        </Group>
      </Stack>
      {sheet}
    </Card>
  );
}

function LabelTest({ shopName }: { shopName: string }) {
  const { t } = useTranslation();
  const { all, selected } = usePresets();
  const select = useLabelPresets((s) => s.select);
  const { print, sheet } = useLabelPrint(selected, shopName);
  return (
    <Card>
      <Stack gap="sm">
        <Title order={4}>{t('hardware.labelTitle')}</Title>
        <Text size="sm" c={hs('text2')}>
          {t('hardware.labelHelp')}
        </Text>
        <Select
          label={t('labels.size')}
          allowDeselect={false}
          data={all.map((p) => ({ value: p.id, label: p.name }))}
          value={selected.id}
          onChange={(id) => {
            if (id) select(id);
          }}
        />
        <div className={classes.labelDesk}>
          <div className={classes.labelPaper}>
            <Label item={SAMPLE_LABEL} preset={selected} shopName={shopName} />
          </div>
        </div>
        <OrientationSelect />
        <Text size="sm" c={hs('text2')}>
          {t('labels.printerHelp')}
        </Text>
        <Group justify="flex-end">
          <Button
            variant="default"
            leftSection={<IconPrinter size={18} stroke={1.75} />}
            onClick={() => {
              print([SAMPLE_LABEL]);
            }}
          >
            {t('labels.printTest')}
          </Button>
        </Group>
      </Stack>
      {sheet}
    </Card>
  );
}
