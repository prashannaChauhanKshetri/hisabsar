import { Button, Card, Skeleton, Stack, Text, Tooltip } from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import {
  IconCloudOff,
  IconFileSpreadsheet,
  IconPrinter,
  IconReportSearch,
} from '@tabler/icons-react';
import { type ReactNode, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorAlert } from '@/components/ui/ErrorAlert';
import { usePrint } from '@/components/ui/use-print';
import type { ApiError } from '@/lib/api-client';

import { ReportPrint } from './ReportPrint';
import { type ReportColumn, ReportTable } from './ReportTable';
import classes from './report.module.css';

export interface ReportView<Row> {
  /** The first column: day, month, design, supplier. */
  heading: string;
  columns: ReportColumn<Row>[];
  rows: Row[];
  total: Row;
  rowKey: (row: Row) => string;
  rowLabel: (row: Row) => string;
  rowDetail?: ((row: Row) => string) | undefined;
  /** Rows over time: a phone shows the latest first. */
  latestFirst?: boolean | undefined;
  /** How the figures are counted, under the table. */
  note: string;
  /** Nothing happened in the period: an empty state instead of a table of zeros. */
  empty: boolean;
  /** What "nothing" means for this report, if not "nothing in this period". */
  emptyTitle?: string | undefined;
  emptyBody?: string | undefined;
  /** A row's name opens it. */
  onRowOpen?: ((row: Row) => void) | undefined;
  /** A row that no longer counts: struck through. */
  rowStruck?: ((row: Row) => boolean) | undefined;
}

interface ReportQuery {
  isPending: boolean;
  isError: boolean;
  isPlaceholderData: boolean;
  error: ApiError | null;
  refetch: () => unknown;
}

interface ReportFrameProps<Row> {
  title: string;
  /** Period and rows, on the left of the one row of controls. */
  controls: ReactNode;
  query: ReportQuery;
  view: ReportView<Row> | null;
  /** The Excel file of what is on screen; null while the period is not valid. */
  excelHref: string | null;
  /** Above the table, where a picture helps. */
  chart?: ReactNode;
  /** Under the table and its note: a second, smaller list. */
  below?: ReactNode;
  shopName: string;
  periodText: string;
  /** The period cannot be asked for: why, instead of figures. */
  problem: string | null;
}

/** What every report shares: controls, Excel and Print, loading, offline, empty, table, note. */
export function ReportFrame<Row>({
  title,
  controls,
  query,
  view,
  excelHref,
  chart,
  below,
  shopName,
  periodText,
  problem,
}: ReportFrameProps<Row>) {
  const { t } = useTranslation();
  const excel = useRef<HTMLAnchorElement>(null);
  const { print, sheet } = usePrint(
    (shown: ReportView<Row>) => (
      <ReportPrint
        shopName={shopName}
        title={title}
        periodText={periodText}
        view={shown}
        printedAt={new Date()}
      />
    ),
    'a4Wide',
  );
  const ready = view !== null && !view.empty && !query.isPlaceholderData;
  useHotkeys([
    ['mod+E', () => excel.current?.click()],
    ['mod+P', () => (ready ? void print(view) : undefined)],
  ]);

  return (
    <>
      <div className={classes.controls}>
        {controls}
        <div className={classes.actions}>
          <Tooltip label="Ctrl+E" openDelay={400}>
            {ready && excelHref ? (
              <Button
                ref={excel}
                component="a"
                variant="default"
                href={excelHref}
                download
                aria-label={t('reports.excelLabel', { report: title })}
                leftSection={<IconFileSpreadsheet size={18} stroke={1.75} />}
              >
                {t('reports.excel')}
              </Button>
            ) : (
              <Button
                variant="default"
                disabled
                aria-label={t('reports.excelLabel', { report: title })}
                leftSection={<IconFileSpreadsheet size={18} stroke={1.75} />}
              >
                {t('reports.excel')}
              </Button>
            )}
          </Tooltip>
          <Tooltip label="Ctrl+P" openDelay={400}>
            <Button
              variant="default"
              disabled={!ready}
              onClick={() => (view ? void print(view) : undefined)}
              leftSection={<IconPrinter size={18} stroke={1.75} />}
            >
              {t('reports.print')}
            </Button>
          </Tooltip>
        </div>
      </div>

      {problem ? (
        <ErrorAlert>{problem}</ErrorAlert>
      ) : query.isPending ? (
        <Stack gap="md" aria-busy>
          <Skeleton h="14rem" radius="lg" />
          <Skeleton h="20rem" radius="lg" />
        </Stack>
      ) : query.isError || view === null ? (
        <Card>
          {query.error?.code === 'network_error' ? (
            <EmptyState
              icon={IconCloudOff}
              title={t('reports.offlineTitle')}
              description={t('reports.offlineBody')}
              action={
                <Button variant="default" onClick={() => void query.refetch()}>
                  {t('routeError.retry')}
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={IconCloudOff}
              title={t('routeError.title')}
              description={t('routeError.body')}
              action={
                <Button variant="default" onClick={() => void query.refetch()}>
                  {t('routeError.retry')}
                </Button>
              }
            />
          )}
        </Card>
      ) : view.empty ? (
        <Card>
          <EmptyState
            icon={IconReportSearch}
            title={view.emptyTitle ?? t('reports.emptyTitle')}
            description={view.emptyBody ?? t('reports.emptyBody')}
          />
        </Card>
      ) : (
        <div
          aria-busy={query.isPlaceholderData}
          className={query.isPlaceholderData ? classes.stale : undefined}
        >
          {chart}
          <ReportTable caption={`${title}, ${periodText}`} {...view} />
          <Text size="xs" c={hs('text2')} className={classes.note}>
            {t('reports.amountsIn')} {view.note}
          </Text>
          {below}
        </div>
      )}
      {sheet}
    </>
  );
}
