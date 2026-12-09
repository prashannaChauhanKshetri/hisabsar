import { Card, Table, Text, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import type { MantineBreakpoint } from '@mantine/core';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { hs } from '@/app/tokens';
import { useTouchMode } from '@/app/touch-mode';

import { type FigureKind, isNegative, useFigure } from './figures';
import classes from './report.module.css';

export interface ReportColumn<Row> {
  key: string;
  label: string;
  kind: FigureKind;
  /** Null: none yet (shown as a dash). */
  value: (row: Row) => number | null;
  /** The one figure a phone shows large on each card. */
  lead?: boolean;
  /** Left out of the table below this width (still on the phone's cards, the print and Excel). */
  from?: MantineBreakpoint | undefined;
  /** A figure that does not add up (days since a sale): the total leaves it blank. */
  noTotal?: boolean | undefined;
}

interface ReportTableProps<Row> {
  caption: string;
  /** The first column: the day or month, the design, the supplier. */
  heading: string;
  columns: ReportColumn<Row>[];
  rows: Row[];
  total: Row;
  rowKey: (row: Row) => string;
  rowLabel: (row: Row) => string;
  /** Under the name, smaller: a design's code and its sizes and colours. */
  rowDetail?: ((row: Row) => string) | undefined;
  /** Rows over time: a phone shows the latest first. */
  latestFirst?: boolean | undefined;
  /** A row's name opens it (a day's cash steps, an expense). */
  onRowOpen?: ((row: Row) => void) | undefined;
  /** A row that no longer counts (a reversed expense): struck through, out of the total. */
  rowStruck?: ((row: Row) => boolean) | undefined;
}

/**
 * A report's rows and the period's total, as the server worked them out (never added up here).
 * A table from the tablet up; on a phone, the total first, then one card per row.
 */
/** Mantine takes no `visibleFrom={undefined}`: only a column that hides says so. */
function shownFrom(column: { from?: MantineBreakpoint | undefined }) {
  return column.from ? { visibleFrom: column.from } : {};
}

export function ReportTable<Row>(props: ReportTableProps<Row>) {
  const phone = useMediaQuery('(max-width: 36em)');
  return phone ? <Cards {...props} /> : <Wide {...props} />;
}

function Wide<Row>({
  caption,
  heading,
  columns,
  rows,
  total,
  rowKey,
  rowLabel,
  rowDetail,
  onRowOpen,
  rowStruck,
}: ReportTableProps<Row>) {
  const { t } = useTranslation();
  const figure = useFigure();
  return (
    <Card padding={0} className={classes.tableCard}>
      <Table.ScrollContainer
        minWidth={0}
        scrollAreaProps={{ viewportProps: { tabIndex: 0, 'aria-label': caption } }}
      >
        <Table stickyHeader verticalSpacing="xs" horizontalSpacing="md" className={classes.table}>
          <caption className={classes.caption}>{caption}</caption>
          <Table.Thead>
            <Table.Tr>
              <Table.Th scope="col">{heading}</Table.Th>
              {columns.map((c) => (
                <Table.Th key={c.key} scope="col" className={classes.num} {...shownFrom(c)}>
                  {c.label}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((row) => (
              <Table.Tr key={rowKey(row)} data-struck={rowStruck?.(row) ? true : undefined}>
                <Table.Th scope="row" className={classes.rowHead}>
                  <RowName row={row} rowLabel={rowLabel} onRowOpen={onRowOpen} />
                  {rowDetail && (
                    <Text size="xs" c={hs('text2')} className={classes.rowDetail}>
                      {rowDetail(row)}
                    </Text>
                  )}
                </Table.Th>
                {columns.map((c) => (
                  <Table.Td
                    key={c.key}
                    className={`${classes.num} hs-num`}
                    {...shownFrom(c)}
                    data-negative={isNegative(c.value(row))}
                  >
                    {figure(c.kind, c.value(row))}
                  </Table.Td>
                ))}
              </Table.Tr>
            ))}
          </Table.Tbody>
          <Table.Tfoot className={classes.foot}>
            <Table.Tr>
              <Table.Th scope="row">{t('reports.total')}</Table.Th>
              {columns.map((c) => (
                <Table.Td
                  key={c.key}
                  className={`${classes.num} hs-num`}
                  {...shownFrom(c)}
                  data-negative={isNegative(c.value(total))}
                >
                  {c.noTotal ? '' : figure(c.kind, c.value(total))}
                </Table.Td>
              ))}
            </Table.Tr>
          </Table.Tfoot>
        </Table>
      </Table.ScrollContainer>
    </Card>
  );
}

function Cards<Row>({
  caption,
  columns,
  rows,
  total,
  rowKey,
  rowLabel,
  rowDetail,
  latestFirst,
  onRowOpen,
  rowStruck,
}: ReportTableProps<Row>) {
  const { t } = useTranslation();
  const lead = columns.find((c) => c.lead) ?? columns[0];
  const rest = columns.filter((c) => c !== lead);
  return (
    <ul className={classes.cards} aria-label={caption}>
      <Card component="li" padding="md" className={classes.totalCard}>
        <RowFigures
          name={t('reports.total')}
          detail=""
          row={total}
          lead={lead?.noTotal ? undefined : lead}
          rest={rest.filter((c) => !c.noTotal)}
        />
      </Card>
      {(latestFirst ? [...rows].reverse() : rows).map((row) => (
        <Card
          component="li"
          key={rowKey(row)}
          padding="md"
          data-struck={rowStruck?.(row) ? true : undefined}
        >
          <RowFigures
            name={<RowName row={row} rowLabel={rowLabel} onRowOpen={onRowOpen} />}
            detail={rowDetail?.(row) ?? ''}
            row={row}
            lead={lead}
            rest={rest}
          />
        </Card>
      ))}
    </ul>
  );
}

/** A row's name; a button when the row opens. */
function RowName<Row>({
  row,
  rowLabel,
  onRowOpen,
}: {
  row: Row;
  rowLabel: (row: Row) => string;
  onRowOpen?: ((row: Row) => void) | undefined;
}) {
  const touch = useTouchMode();
  if (!onRowOpen) return <>{rowLabel(row)}</>;
  return (
    <UnstyledButton
      className={classes.rowOpen}
      data-touch={touch || undefined}
      onClick={() => {
        onRowOpen(row);
      }}
    >
      {rowLabel(row)}
    </UnstyledButton>
  );
}

function RowFigures<Row>({
  name,
  detail,
  row,
  lead,
  rest,
}: {
  name: ReactNode;
  detail: string;
  row: Row;
  lead: ReportColumn<Row> | undefined;
  rest: ReportColumn<Row>[];
}) {
  const figure = useFigure();
  return (
    <>
      <div className={classes.cardHead}>
        <div>
          <Text fw={600}>{name}</Text>
          {detail && (
            <Text size="xs" c={hs('text2')}>
              {detail}
            </Text>
          )}
        </div>
        {lead && (
          <div className={classes.lead}>
            <Text size="xs" c={hs('text2')}>
              {lead.label}
            </Text>
            <Text fw={700} className="hs-num" data-negative={isNegative(lead.value(row))}>
              {figure(lead.kind, lead.value(row))}
            </Text>
          </div>
        )}
      </div>
      <dl className={classes.pairs}>
        {rest.map((c) => (
          <div key={c.key} className={classes.pair}>
            <dt>{c.label}</dt>
            <dd className="hs-num" data-negative={isNegative(c.value(row))}>
              {figure(c.kind, c.value(row))}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
