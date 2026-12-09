// Dates in Bikram Sambat (BS) and Gregorian (AD), always computed in Nepal time (ADR 0008).
//
// Two rules make every device agree on "which day is it":
//   1. An instant (a JS Date / ISO timestamp) is first turned into the *Nepal* calendar date with Intl,
//      never with the device's own time zone. Nepal midnight is 18:15 UTC the day before.
//   2. Only that Nepal date is converted to BS.

import NepaliDate from 'nepali-date-converter';

import { toNepaliDigits } from './digits';

export const NEPAL_TIME_ZONE = 'Asia/Kathmandu';

/** Which calendar(s) dates are shown in. A per-device setting; `bs` by default. */
export type CalendarDisplay = 'bs' | 'ad' | 'both';
export type Calendar = 'bs' | 'ad';
export type Language = 'en' | 'ne';

/** A day with no time attached. `month` is 1–12 in both calendars (Baisakh = 1, January = 1). */
export interface CalendarDate {
  readonly year: number;
  readonly month: number;
  readonly day: number;
}

/** BS month numbers used in fiscal-year logic. */
const SHRAWAN = 4;

const BS_MONTHS: Record<Language, readonly string[]> = {
  en: [
    'Baisakh',
    'Jestha',
    'Ashadh',
    'Shrawan',
    'Bhadra',
    'Ashwin',
    'Kartik',
    'Mangsir',
    'Poush',
    'Magh',
    'Falgun',
    'Chaitra',
  ],
  ne: ['बैशाख', 'जेठ', 'असार', 'साउन', 'भदौ', 'असोज', 'कात्तिक', 'मंसिर', 'पुस', 'माघ', 'फागुन', 'चैत'],
};

const nepalDateParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: NEPAL_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The AD calendar date in Nepal at this instant, whatever the device's time zone. */
export function nepalDateOf(instant: Date): CalendarDate {
  const parts = Object.fromEntries(
    nepalDateParts.formatToParts(instant).map((p) => [p.type, p.value] as const),
  );
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}

/** AD calendar date → BS calendar date. */
export function adToBs(ad: CalendarDate): CalendarDate {
  // The library reads the Date's *local* fields (getFullYear, getMonth, getDate). Building the Date
  // from local fields makes those reads return exactly `ad`, on any device. Noon, not midnight, so a
  // daylight-saving jump at midnight in the device's zone cannot move it to another day.
  const bs = new NepaliDate(new Date(ad.year, ad.month - 1, ad.day, 12));
  return { year: bs.getYear(), month: bs.getMonth() + 1, day: bs.getDate() };
}

/** BS calendar date → AD calendar date. Throws RangeError for days that do not exist (e.g. day 33). */
export function bsToAd(bs: CalendarDate): CalendarDate {
  // The library silently rolls invalid days into the next month; converting back catches that.
  const { year, month, date } = new NepaliDate(bs.year, bs.month - 1, bs.day).getAD();
  const ad = { year, month: month + 1, day: date };
  const back = adToBs(ad);
  if (back.year !== bs.year || back.month !== bs.month || back.day !== bs.day) {
    throw new RangeError(
      `${String(bs.year)}-${String(bs.month)}-${String(bs.day)} is not a BS date`,
    );
  }
  return ad;
}

/** The BS date in Nepal at this instant. */
export function bsDateOf(instant: Date): CalendarDate {
  return adToBs(nepalDateOf(instant));
}

function addDays(ad: CalendarDate, days: number): CalendarDate {
  const d = new Date(Date.UTC(ad.year, ad.month - 1, ad.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export interface Period {
  /** First and last day, inclusive, as AD calendar dates in Nepal (the form the API takes). */
  readonly first: CalendarDate;
  readonly last: CalendarDate;
}

/** The month containing `instant`, in the given calendar: Mangsir 1–30 for BS, 1–31 Dec for AD. */
export function monthOf(instant: Date, calendar: Calendar): Period {
  if (calendar === 'ad') {
    const { year, month } = nepalDateOf(instant);
    const first = { year, month, day: 1 };
    return { first, last: addDays({ year, month: month + 1, day: 1 }, -1) };
  }
  const { year, month } = bsDateOf(instant);
  const next =
    month === 12 ? { year: year + 1, month: 1, day: 1 } : { year, month: month + 1, day: 1 };
  return { first: bsToAd({ year, month, day: 1 }), last: addDays(bsToAd(next), -1) };
}

/** This month and the ones before it, newest first. */
export function recentMonths(now: Date, calendar: Calendar, count: number): Period[] {
  const months: Period[] = [];
  let instant = now;
  while (months.length < count) {
    const month = monthOf(instant, calendar);
    months.push(month);
    // The day before this month. 06:00 UTC is about noon in Nepal, safely inside that day.
    const { year, month: number, day } = month.first;
    instant = new Date(Date.UTC(year, number - 1, day - 1, 6));
  }
  return months;
}

/** `2026-12-03`: a day as the API takes it. `daysLater` counts from there (-1 = the day before). */
export function isoDay(day: CalendarDate, daysLater = 0): string {
  return new Date(Date.UTC(day.year, day.month - 1, day.day + daysLater))
    .toISOString()
    .slice(0, 10);
}

/** Whole days since `instant`, by the calendar in Nepal: 0 = today, 1 = yesterday. */
export function daysSince(instant: Date, now = new Date()): number {
  const day = ({ year, month, day: d }: CalendarDate) => Date.UTC(year, month - 1, d) / 86_400_000;
  return day(nepalDateOf(now)) - day(nepalDateOf(instant));
}

export interface FiscalYear extends Period {
  /** BS year the fiscal year starts in: 2083 for FY 2083/84. */
  readonly startYearBs: number;
  /** `2083/84` — for people. */
  readonly label: string;
  /** `8384` — for bill numbers, e.g. FEM-R1-8384-000124 (plan §8.2). */
  readonly code: string;
}

/**
 * Nepal's fiscal year containing `instant`: Shrawan 1 to the last day of Ashadh (BS). Always the BS
 * fiscal year, even when dates are displayed in AD, because bill numbering depends on it.
 */
export function fiscalYearOf(instant: Date): FiscalYear {
  const bs = bsDateOf(instant);
  const start = bs.month >= SHRAWAN ? bs.year : bs.year - 1;
  const yy = (y: number) => String(y % 100).padStart(2, '0');
  return {
    startYearBs: start,
    label: `${String(start)}/${yy(start + 1)}`,
    code: `${yy(start)}${yy(start + 1)}`,
    first: bsToAd({ year: start, month: SHRAWAN, day: 1 }),
    last: addDays(bsToAd({ year: start + 1, month: SHRAWAN, day: 1 }), -1),
  };
}

export interface DateFormatOptions {
  /** Month names in this language. */
  language: Language;
  /** Devanagari digits. A device setting, independent of language (ADR 0008). */
  nepaliDigits?: boolean;
}

/** `2083 Mangsir 15` / `२०८३ मंसिर १५` */
export function formatBs(
  instant: Date,
  { language, nepaliDigits = false }: DateFormatOptions,
): string {
  const { year, month, day } = bsDateOf(instant);
  const text = `${String(year)} ${BS_MONTHS[language][month - 1] ?? ''} ${String(day)}`;
  return nepaliDigits ? toNepaliDigits(text) : text;
}

// Own month names instead of Intl's locale data: browsers ship different ICU data, and some (e.g.
// Chromium headless) have no Nepali, silently falling back to "December 2, 2026". The *date* still
// comes from Intl with the Nepal time zone, which every browser supports.
const AD_MONTHS: Record<Language, readonly string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  ne: [
    'जनवरी',
    'फेब्रुअरी',
    'मार्च',
    'अप्रिल',
    'मे',
    'जुन',
    'जुलाई',
    'अगस्ट',
    'सेप्टेम्बर',
    'अक्टोबर',
    'नोभेम्बर',
    'डिसेम्बर',
  ],
};

/** `1 Dec 2026` / `2026 डिसेम्बर 1` (Nepal date, whatever the device zone). */
export function formatAd(
  instant: Date,
  { language, nepaliDigits = false }: DateFormatOptions,
): string {
  const { year, month, day } = nepalDateOf(instant);
  const name = AD_MONTHS[language][month - 1] ?? '';
  // English day-first (unambiguous, en-GB style); Nepali year-first, matching BS dates.
  const text =
    language === 'en'
      ? `${String(day)} ${name} ${String(year)}`
      : `${String(year)} ${name} ${String(day)}`;
  return nepaliDigits ? toNepaliDigits(text) : text;
}

/** `2083 Mangsir` / `Dec 2026` */
export function formatMonth(
  month: Period,
  calendar: Calendar,
  { language, nepaliDigits = false }: DateFormatOptions,
): string {
  const { year, month: number } = calendar === 'bs' ? adToBs(month.first) : month.first;
  const name = (calendar === 'bs' ? BS_MONTHS : AD_MONTHS)[language][number - 1] ?? '';
  const text =
    calendar === 'ad' && language === 'en' ? `${name} ${String(year)}` : `${String(year)} ${name}`;
  return nepaliDigits ? toNepaliDigits(text) : text;
}

/** Formats per the display setting; `both` gives `2083 Mangsir 15 (1 Dec 2026)`. */
export function formatDate(
  instant: Date,
  display: CalendarDisplay,
  options: DateFormatOptions,
): string {
  if (display === 'ad') return formatAd(instant, options);
  if (display === 'bs') return formatBs(instant, options);
  return `${formatBs(instant, options)} (${formatAd(instant, options)})`;
}

const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: NEPAL_TIME_ZONE,
});

/** The time in Nepal, e.g. 14:05 (or १४:०५ with Nepali digits). */
export function formatTime(date: Date, { nepaliDigits = false } = {}): string {
  const text = clock.format(date);
  return nepaliDigits ? toNepaliDigits(text) : text;
}

/** Month names of a calendar, Baisakh (or January) first. */
export function monthNames(calendar: Calendar, language: Language): readonly string[] {
  return (calendar === 'bs' ? BS_MONTHS : AD_MONTHS)[language];
}

/** Days in a month: 29–32 for BS, 28–31 for AD. */
export function daysInMonth(calendar: Calendar, year: number, month: number): number {
  if (calendar === 'ad') return new Date(Date.UTC(year, month, 0)).getUTCDate();
  for (let day = 32; day > 29; day -= 1) {
    try {
      bsToAd({ year, month, day });
      return day;
    } catch {
      // not a day of this month; try one fewer
    }
  }
  return 29;
}

/** `2026-12-08` (an AD day, as the API takes it) in the given calendar. */
export function dayIn(iso: string, calendar: Calendar): CalendarDate {
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  const ad = { year, month, day };
  return calendar === 'bs' ? adToBs(ad) : ad;
}

/** A day of the given calendar as the API takes it (AD, `2026-12-08`). */
export function isoOf(day: CalendarDate, calendar: Calendar): string {
  return isoDay(calendar === 'bs' ? bsToAd(day) : day);
}

/** An AD day from the API (`2026-12-08`) as an instant at noon in Nepal, to show it as a date. */
export function noonInNepal(iso: string): Date {
  return new Date(`${iso}T12:00:00+05:45`);
}
