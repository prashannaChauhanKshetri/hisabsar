import { Select } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { DayInput } from '@/components/ui/DayInput';

import { PRESETS } from './periods';
import classes from './report.module.css';
import type { Period, PeriodSearch } from './use-period';

/** Today, this week, this month, last month, this fiscal year, or chosen days. */
export function PeriodPicker({
  period,
  onChange,
}: {
  period: Period;
  /** A preset, or chosen days. */
  onChange: (next: PeriodSearch) => void;
}) {
  const { t } = useTranslation();
  const { preset, days } = period;
  return (
    <>
      <Select
        className={classes.preset}
        label={t('reports.period')}
        allowDeselect={false}
        data={PRESETS.map((value) => ({ value, label: t(`reports.preset_${value}`) }))}
        value={preset}
        onChange={(value) => {
          if (!value) return;
          // A custom period starts from the days on screen, to be changed from there.
          onChange({
            period: value,
            from: value === 'custom' ? days.firstDay : undefined,
            to: value === 'custom' ? days.lastDay : undefined,
          });
        }}
      />
      {preset === 'custom' && (
        <>
          <DayInput
            label={t('reports.from')}
            value={days.firstDay}
            onChange={(from) => {
              onChange({ period: preset, from, to: days.lastDay });
            }}
          />
          <DayInput
            label={t('reports.to')}
            value={days.lastDay}
            onChange={(to) => {
              onChange({ period: preset, from: days.firstDay, to });
            }}
          />
        </>
      )}
    </>
  );
}
