import { Text, Tooltip, type TextProps } from '@mantine/core';

import { formatAd, formatBs, formatDate } from '@/lib/calendar';
import { usePreferences } from '@/lib/preferences';

interface DateTextProps extends TextProps {
  /** An instant: a Date or an ISO 8601 timestamp from the API. */
  value: Date | string;
}

/**
 * Shows a date in the device's chosen calendar (BS, AD or both; ADR 0008), always as the Nepal date.
 * With one calendar shown, the other is in a tooltip (plan §12.3: "AD in a tooltip").
 */
export function DateText({ value, ...props }: DateTextProps) {
  const { calendarDisplay, language, nepaliDigits } = usePreferences();
  const instant = typeof value === 'string' ? new Date(value) : value;
  const options = { language, nepaliDigits };

  const text = (
    <Text span {...props}>
      <time dateTime={instant.toISOString()}>{formatDate(instant, calendarDisplay, options)}</time>
    </Text>
  );
  if (calendarDisplay === 'both') return text;

  const other = calendarDisplay === 'bs' ? formatAd(instant, options) : formatBs(instant, options);
  return <Tooltip label={other}>{text}</Tooltip>;
}
