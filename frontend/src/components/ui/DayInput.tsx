import { Input, Select } from '@mantine/core';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { useTouchMode } from '@/app/touch-mode';
import {
  dayIn,
  daysInMonth,
  formatAd,
  formatBs,
  isoDay,
  isoOf,
  monthNames,
  nepalDateOf,
  noonInNepal,
} from '@/lib/calendar';
import { toNepaliDigits } from '@/lib/digits';
import { usePreferences } from '@/lib/preferences';

import classes from './day-input.module.css';

interface DayInputProps {
  label: string;
  /** An AD day as the API takes it (`2026-12-08`). */
  value: string;
  onChange: (iso: string) => void;
  error?: string | null;
  required?: boolean;
  /** How many years back can be chosen (this year included). */
  years?: number;
}

/**
 * A day, picked as year, month and day in the device's calendar (BS by default, ADR 0008). Never a
 * day in the future. The other calendar's date is shown under it, so a bill dated in AD can be
 * checked too.
 */
export function DayInput({ label, value, onChange, error, required, years = 2 }: DayInputProps) {
  const { t } = useTranslation();
  const touch = useTouchMode();
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const calendar = calendarDisplay === 'ad' ? 'ad' : 'bs';
  const id = useId();
  const digits = (n: number) => (nepaliDigits ? toNepaliDigits(String(n)) : String(n));

  const today = dayIn(isoDay(nepalDateOf(new Date())), calendar);
  const chosen = dayIn(value, calendar);
  const lastMonth = chosen.year === today.year ? today.month : 12;
  const lastDay =
    chosen.year === today.year && chosen.month === today.month
      ? today.day
      : daysInMonth(calendar, chosen.year, chosen.month);

  /** A change of year or month keeps the day where it can, and never passes today. */
  const pick = (year: number, month: number, day: number) => {
    const m = year === today.year ? Math.min(month, today.month) : month;
    const most =
      year === today.year && m === today.month ? today.day : daysInMonth(calendar, year, m);
    onChange(isoOf({ year, month: m, day: Math.min(day, most) }, calendar));
  };

  const instant = noonInNepal(value);
  const other =
    calendar === 'bs'
      ? formatAd(instant, { language, nepaliDigits })
      : formatBs(instant, { language, nepaliDigits });
  const size = touch ? 'lg' : 'sm';
  // At touch size the chevron's area is as wide as the box is tall, which hides the year and day.
  const select = { size, ...(touch ? { rightSectionWidth: '1.75rem' } : {}) };

  return (
    <Input.Wrapper
      label={label}
      description={other}
      error={error}
      required={required ?? false}
      size={size}
      id={id}
    >
      <div className={classes.parts} role="group" aria-label={label}>
        <Select
          {...select}
          className={classes.year}
          aria-label={t('dayInput.year')}
          allowDeselect={false}
          data={Array.from({ length: years }, (_, i) => {
            const year = today.year - i;
            return { value: String(year), label: digits(year) };
          })}
          value={String(chosen.year)}
          onChange={(v) => {
            if (v) pick(Number(v), chosen.month, chosen.day);
          }}
        />
        <Select
          {...select}
          className={classes.month}
          aria-label={t('dayInput.month')}
          allowDeselect={false}
          data={monthNames(calendar, language)
            .slice(0, lastMonth)
            .map((name, i) => ({ value: String(i + 1), label: name }))}
          value={String(chosen.month)}
          onChange={(v) => {
            if (v) pick(chosen.year, Number(v), chosen.day);
          }}
        />
        <Select
          {...select}
          className={classes.day}
          aria-label={t('dayInput.day')}
          allowDeselect={false}
          data={Array.from({ length: lastDay }, (_, i) => ({
            value: String(i + 1),
            label: digits(i + 1),
          }))}
          value={String(chosen.day)}
          onChange={(v) => {
            if (v) pick(chosen.year, chosen.month, Number(v));
          }}
        />
      </div>
    </Input.Wrapper>
  );
}
