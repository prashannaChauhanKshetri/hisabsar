import {
  Badge,
  Button,
  Card,
  Group,
  ScrollArea,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { Dropzone } from '@mantine/dropzone';
import {
  IconArrowLeft,
  IconCircleCheck,
  IconDownload,
  IconFileSpreadsheet,
  IconLock,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { catalogImport, catalogImportPreview, getCatalogImportTemplateUrl } from '@/api/hisabsar';
import type { ImportBatch, ImportLine, ImportPreview, ImportProblem } from '@/api/model';
import { hs } from '@/app/tokens';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { PageHeader } from '@/components/ui/PageHeader';
import { RouterActionIcon, RouterButton } from '@/components/ui/RouterLinks';
import { API_BASE, type ApiError } from '@/lib/api-client';
import { formatNpr, formatRupees } from '@/lib/money';
import { usePreferences } from '@/lib/preferences';

import classes from './products.module.css';
import { useDigits } from '@/lib/use-digits';

const MAX_BYTES = 5 * 1024 * 1024;
// Windows often calls a .csv "application/vnd.ms-excel"; the server checks the file itself.
const ACCEPT = {
  'text/csv': ['.csv'],
  'application/vnd.ms-excel': ['.csv'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
};

/** Import products from a file (1G): template, upload, preview with every problem, then import. */
export function ImportScreen({ canImport }: { canImport: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader
        title={t('productImport.title')}
        breadcrumb={[t('products.title'), t('productImport.title')]}
        back={
          <RouterActionIcon to="/products" variant="subtle" aria-label={t('products.title')}>
            <IconArrowLeft size={20} stroke={1.75} />
          </RouterActionIcon>
        }
      />
      {canImport ? (
        <Importer />
      ) : (
        <EmptyState
          icon={IconLock}
          title={t('productImport.notAllowedTitle')}
          description={t('productImport.notAllowedBody')}
        />
      )}
    </>
  );
}

function Importer() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [rejected, setRejected] = useState(false);
  // One key per file chosen: sending the same import again saves it once.
  const [clientUuid, setClientUuid] = useState(() => crypto.randomUUID());
  const result = useRef<HTMLDivElement>(null);
  const preview = useMutation<ImportPreview, ApiError, File>({
    mutationFn: (chosen) => catalogImportPreview({ file: chosen }),
    // The preview is below the upload: bring it into view, or nothing would seem to happen.
    onSuccess: () => {
      requestAnimationFrame(() => {
        result.current?.scrollIntoView({ block: 'start' });
      });
    },
  });
  const save = useMutation<ImportBatch, ApiError, File>({
    mutationFn: (chosen) => catalogImport({ file: chosen, clientUuid }),
    onSuccess: () => {
      void queryClient.invalidateQueries();
    },
  });

  const choose = (chosen: File) => {
    setFile(chosen);
    setRejected(false);
    setClientUuid(crypto.randomUUID());
    save.reset();
    preview.mutate(chosen);
  };
  const startAgain = () => {
    setFile(null);
    preview.reset();
    save.reset();
  };

  if (save.data) return <Imported batch={save.data} onAnother={startAgain} />;

  const plan = preview.data;
  const ready = plan?.problemCount === 0 && plan.newVariants > 0 && file;

  return (
    <Stack gap="lg">
      <Card padding="lg">
        <Title order={2} size="h5">
          {t('productImport.step1')}
        </Title>
        <Text size="sm" c={hs('text2')} mt={4} mb="md">
          {t('productImport.step1Help')}
        </Text>
        <Group gap="sm">
          <Button
            component="a"
            href={`${API_BASE}${getCatalogImportTemplateUrl({ kind: 'xlsx' })}`}
            download
            variant="default"
            leftSection={<IconDownload size={18} stroke={1.75} />}
          >
            {t('productImport.templateXlsx')}
          </Button>
          <Button
            component="a"
            href={`${API_BASE}${getCatalogImportTemplateUrl({ kind: 'csv' })}`}
            download
            variant="default"
            leftSection={<IconDownload size={18} stroke={1.75} />}
          >
            {t('productImport.templateCsv')}
          </Button>
        </Group>
      </Card>

      <Card padding="lg">
        <Title order={2} size="h5" mb="md">
          {t('productImport.step2')}
        </Title>
        <Dropzone
          onDrop={([chosen]) => {
            if (chosen) choose(chosen);
          }}
          onReject={() => {
            setRejected(true);
          }}
          accept={ACCEPT}
          maxSize={MAX_BYTES}
          maxFiles={1}
          multiple={false}
          loading={preview.isPending}
          aria-label={t('productImport.step2')}
        >
          <Group justify="center" gap="md" mih="6rem" style={{ pointerEvents: 'none' }}>
            <IconFileSpreadsheet size={32} stroke={1.75} color={hs('text2')} aria-hidden />
            <div>
              <Text ta="center" fw={600}>
                {file ? file.name : t('productImport.drop')}
              </Text>
              <Text size="sm" c={hs('text2')} ta="center">
                {file ? t('productImport.dropAnother') : t('productImport.dropHelp')}
              </Text>
            </div>
          </Group>
        </Dropzone>
        {rejected && <ErrorAlert>{t('productImport.wrongFile')}</ErrorAlert>}
        {preview.error && <ErrorAlert>{t(`errors.${preview.error.code}`)}</ErrorAlert>}
      </Card>

      <div ref={result} className={classes.importResult}>
        {plan && file && (
          <Preview
            plan={plan}
            importing={save.isPending}
            error={save.error}
            onImport={
              ready
                ? () => {
                    save.mutate(file);
                  }
                : null
            }
          />
        )}
      </div>
    </Stack>
  );
}

interface PreviewProps {
  plan: ImportPreview;
  importing: boolean;
  error: ApiError | null;
  /** Null while the file has problems, or adds nothing. */
  onImport: (() => void) | null;
}

function Preview({ plan, importing, error, onImport }: PreviewProps) {
  const { t } = useTranslation();
  const names = [
    ...plan.newCategories.map((name) => ({ name, kind: t('productImport.category') })),
    ...plan.newSizes.map((name) => ({ name, kind: t('productImport.size') })),
    ...plan.newColours.map((name) => ({ name, kind: t('productImport.colour') })),
  ];

  return (
    <Stack gap="lg">
      <Title order={2} size="h4">
        {t('productImport.step3')}
      </Title>
      {plan.problemCount > 0 && <Problems plan={plan} />}
      <SimpleGrid cols={{ base: 2, md: 4 }} spacing="md">
        <Figure label={t('productImport.newProducts')} value={plan.newProducts} />
        <Figure label={t('productImport.newVariants')} value={plan.newVariants} />
        <Figure label={t('productImport.stockUnits')} value={plan.stockUnits} />
        <Figure label={t('productImport.alreadyThere')} value={plan.existingVariants} />
      </SimpleGrid>

      {names.length > 0 && (
        <Card padding="lg">
          <Text fw={600}>{t('productImport.newNames')}</Text>
          <Text size="sm" c={hs('text2')} mb="sm">
            {t('productImport.newNamesHelp')}
          </Text>
          <Group gap="xs">
            {names.map(({ name, kind }) => (
              <Badge key={`${kind}-${name}`} variant="light" color="teal" tt="none" size="lg">
                {kind}: {name}
              </Badge>
            ))}
          </Group>
        </Card>
      )}
      {plan.ignoredColumns.length > 0 && (
        <Text size="sm" c={hs('text2')}>
          {t('productImport.ignored', { columns: plan.ignoredColumns.join(', ') })}
        </Text>
      )}

      {plan.lines.length > 0 && <Lines plan={plan} />}

      {error && <ErrorAlert>{t(`errors.${error.code}`)}</ErrorAlert>}
      <Group justify="flex-end" gap="md">
        {!onImport && plan.problemCount === 0 && (
          <Text size="sm" c={hs('text2')}>
            {t('productImport.nothingNew')}
          </Text>
        )}
        <Button size="md" disabled={!onImport} loading={importing} onClick={() => onImport?.()}>
          {t('productImport.import', { count: plan.newVariants })}
        </Button>
      </Group>
    </Stack>
  );
}

function Figure({ label, value }: { label: string; value: number }) {
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  return (
    <Card padding="md">
      <Text size="sm" c={hs('text2')}>
        {label}
      </Text>
      <Text className={`${classes.figure} hs-num`}>{formatRupees(value, { nepaliDigits })}</Text>
    </Card>
  );
}

function Problems({ plan }: { plan: ImportPreview }) {
  const { t } = useTranslation();
  const message = (p: ImportProblem) =>
    t(`productImport.problem_${p.code}`, { row: p.otherRow ?? '' });
  return (
    <Card padding={0}>
      <Stack gap="xs" p="md">
        <ErrorAlert>
          {t('productImport.problems', { count: plan.problemCount })}
          {plan.problemCount > plan.problems.length &&
            ` ${t('productImport.problemsFirst', { count: plan.problems.length })}`}
        </ErrorAlert>
      </Stack>
      <Table striped verticalSpacing="xs">
        <Table.Thead>
          <Table.Tr>
            <Table.Th className="hs-num">{t('productImport.row')}</Table.Th>
            <Table.Th>{t('productImport.column')}</Table.Th>
            <Table.Th>{t('productImport.problem')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {plan.problems.map((p, i) => (
            <Table.Tr key={i}>
              <Table.Td className="hs-num">{p.row}</Table.Td>
              <Table.Td>{t(`productImport.column_${p.column}`)}</Table.Td>
              <Table.Td>{message(p)}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Card>
  );
}

function Lines({ plan }: { plan: ImportPreview }) {
  const digits = useDigits();
  const { t } = useTranslation();
  const nepaliDigits = usePreferences((s) => s.nepaliDigits);
  const npr = (amount: number | null) =>
    amount === null ? '' : formatNpr(amount, { nepaliDigits });
  return (
    <Card padding={0}>
      <Text fw={600} p="md" pb="xs">
        {/* Rows with a problem are not in the sample: they would not be saved. */}
        {plan.problemCount > 0
          ? t('productImport.goodRows')
          : plan.rows > plan.lines.length
            ? t('productImport.firstRows', { count: plan.lines.length, total: plan.rows })
            : t('productImport.allRows')}
      </Text>
      <ScrollArea
        type="auto"
        viewportProps={{ tabIndex: 0, 'aria-label': t('productImport.rowsTable') }}
      >
        <Table striped verticalSpacing="xs" className={classes.importTable}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th className="hs-num">{t('productImport.row')}</Table.Th>
              <Table.Th>{t('productImport.column_code')}</Table.Th>
              <Table.Th>{t('productImport.column_name')}</Table.Th>
              <Table.Th>{t('productImport.column_size')}</Table.Th>
              <Table.Th>{t('productImport.column_colour')}</Table.Th>
              <Table.Th ta="end">{t('productImport.column_price')}</Table.Th>
              <Table.Th ta="end">{t('productImport.column_cost')}</Table.Th>
              <Table.Th ta="end">{t('productImport.column_stock')}</Table.Th>
              <Table.Th>{t('productImport.column_barcode')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {plan.lines.map((line: ImportLine) => (
              <Table.Tr key={line.row} {...(line.exists && { c: hs('text2') })}>
                <Table.Td className="hs-num">{line.row}</Table.Td>
                <Table.Td>{line.code}</Table.Td>
                <Table.Td>
                  {line.name}
                  {line.exists && (
                    <Badge ml="xs" variant="light" color="sage" size="sm">
                      {t('productImport.there')}
                    </Badge>
                  )}
                </Table.Td>
                <Table.Td>{line.size}</Table.Td>
                <Table.Td>{line.colour}</Table.Td>
                <Table.Td ta="end" className="hs-num">
                  {npr(line.priceNpr)}
                </Table.Td>
                <Table.Td ta="end" className="hs-num">
                  {npr(line.costNpr)}
                </Table.Td>
                <Table.Td ta="end" className="hs-num">
                  {digits(line.stock)}
                </Table.Td>
                <Table.Td className="hs-num">
                  {line.exists ? '' : line.barcode || t('productImport.newBarcode')}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </ScrollArea>
    </Card>
  );
}

function Imported({ batch, onAnother }: { batch: ImportBatch; onAnother: () => void }) {
  const { t } = useTranslation();
  return (
    <Card padding="lg" maw="40rem">
      <Group gap="sm" wrap="nowrap" align="flex-start">
        <IconCircleCheck size={28} stroke={1.75} color={hs('successText')} aria-hidden />
        <div>
          <Title order={2} size="h4">
            {t('productImport.done')}
          </Title>
          <Text mt={4}>
            {t('productImport.doneBody', {
              products: t('productImport.doneProducts', { count: batch.products }),
              variants: t('productImport.doneVariants', { count: batch.variants }),
              stock: t('productImport.doneStock', { count: batch.stockUnits }),
            })}
          </Text>
          <Text size="sm" c={hs('text2')} mt={4}>
            {t('productImport.doneHelp')}
          </Text>
        </div>
      </Group>
      <Group gap="sm" mt="lg">
        <RouterButton to="/products">{t('productImport.seeProducts')}</RouterButton>
        <RouterButton to="/labels" variant="default">
          {t('productImport.printLabels')}
        </RouterButton>
        <Button variant="default" onClick={onAnother}>
          {t('productImport.another')}
        </Button>
      </Group>
    </Card>
  );
}
