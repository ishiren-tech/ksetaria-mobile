// Ported from ksetaria-web/src/utils/calendar/calendarHolidays.js,
// customHolidays.js and calendarUtils.js: the public holidays of the country
// chosen in Settings › System, merged with the user's own holidays, which win
// on the days they cover. Singapore's come from data.gov.sg (with Monday
// substitutes for those that fall on a Sunday), every other country's from the
// API (services/publicHolidayService.ts there), which already counts theirs.

import { getCountryHolidays } from '@/lib/api';
import { addDays, parseDateKey, toDateKey } from '@/lib/dailyLogs';
import type { CustomHoliday } from '@/lib/types';

export const HOLIDAY_FETCH_ERROR_MESSAGE = 'Cannot retrieve holidays at the moment.';

/** Whose holidays are shown until the person picks another country. */
export const DEFAULT_HOLIDAY_COUNTRY = 'SG';

const DATASET_ID = 'd_8ef23381f9417e4d4254ee8b4dcdb176';
const PAGE_SIZE = 100;
/** A ceiling on the paging, in case a malformed total keeps it going. */
const MAX_RECORDS = 2000;

/** dateKey -> name, by year. */
type HolidaysByYear = Record<string, Record<string, string>>;

let singaporeCache: Promise<HolidaysByYear> | null = null;

async function fetchSingaporeHolidays(): Promise<HolidaysByYear> {
  const records: { date?: string; holiday?: string }[] = [];
  let total = Infinity;
  // The dataset comes back oldest first and grows a year at a time, so it is
  // paged through rather than read with one capped request.
  while (records.length < total && records.length < MAX_RECORDS) {
    const response = await fetch(
      `https://data.gov.sg/api/action/datastore_search?resource_id=${DATASET_ID}&limit=${PAGE_SIZE}&offset=${records.length}`
    );
    if (!response.ok) throw new Error(`data.gov.sg responded with ${response.status}`);
    const payload = await response.json();
    if (!payload?.success || !Array.isArray(payload.result?.records)) {
      throw new Error('data.gov.sg returned an unexpected payload');
    }
    records.push(...payload.result.records);
    total = Number(payload.result.total) || records.length;
    if (payload.result.records.length === 0) break;
  }

  const byYear: HolidaysByYear = {};
  for (const { date, holiday } of records) {
    if (!date || !holiday) continue;
    const year = date.slice(0, 4);
    (byYear[year] ??= {})[date] = holiday.replace(/\s+/g, ' ').trim();
  }
  return byYear;
}

/** A holiday on a Sunday is observed on the Monday after. */
function withMondaySubstitutes(holidays: Record<string, string>) {
  const result = { ...holidays };
  for (const dateKey of Object.keys(holidays)) {
    if (parseDateKey(dateKey).getDay() === 0) result[addDays(dateKey, 1)] = 'Substitute Holiday';
  }
  return result;
}

/** A country's public holidays over the given years: dateKey -> name. */
export async function loadPublicHolidays(
  years: number[],
  country = DEFAULT_HOLIDAY_COUNTRY
): Promise<Record<string, string>> {
  if (country !== DEFAULT_HOLIDAY_COUNTRY) {
    const holidays = await getCountryHolidays(country, [...new Set(years)]);
    return Object.fromEntries(holidays.map(({ date, name }) => [date, name]));
  }
  // Singapore's whole list is fetched once per app run.
  singaporeCache ??= fetchSingaporeHolidays().catch((error) => {
    singaporeCache = null;
    throw error;
  });
  const byYear = await singaporeCache;
  return Object.assign(
    {},
    ...[...new Set(years)].map((year) => withMondaySubstitutes(byYear[year] ?? {}))
  );
}

export function eachDateKeyInRange(from: string, to: string): string[] {
  const keys: string[] = [];
  for (let key = from; key <= to; key = addDays(key, 1)) keys.push(key);
  return keys;
}

/** "Trip Day 2" on the second day of a span; the bare name on a single day. */
function customHolidayName(holiday: CustomHoliday, dateKey: string): string {
  if (holiday.dateFrom === holiday.dateTo) return holiday.name;
  const day = eachDateKeyInRange(holiday.dateFrom, holiday.dateTo).indexOf(dateKey) + 1;
  return day > 0 ? `${holiday.name} Day ${day}` : holiday.name;
}

export type HolidayListItem = { dateKey: string; name: string; dateLabel: string; custom: boolean };

/** "Thu, 25 Dec 2026", as the web's holiday lists date them. */
export function formatHolidayListDate(dateKey: string): string {
  return parseDateKey(dateKey).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** Holidays from today to the end of this year, public and the user's own. */
export function getUpcomingHolidays(
  publicHolidays: Record<string, string>,
  custom: CustomHoliday[],
  from = new Date()
): HolidayListItem[] {
  const todayKey = toDateKey(from);
  const yearPrefix = `${from.getFullYear()}-`;
  const byDate = new Map<string, HolidayListItem>();

  for (const [dateKey, name] of Object.entries(publicHolidays)) {
    byDate.set(dateKey, {
      dateKey,
      name,
      dateLabel: formatHolidayListDate(dateKey),
      custom: false,
    });
  }
  for (const holiday of custom) {
    const [start, end] = [holiday.dateFrom, holiday.dateTo].sort();
    if (!start || !end) continue;
    for (const dateKey of eachDateKeyInRange(start, end)) {
      byDate.set(dateKey, {
        dateKey,
        name: customHolidayName({ ...holiday, dateFrom: start, dateTo: end }, dateKey),
        dateLabel: formatHolidayListDate(dateKey),
        custom: true,
      });
    }
  }

  return [...byDate.values()]
    .filter((item) => item.dateKey.startsWith(yearPrefix) && item.dateKey >= todayKey)
    .sort((left, right) => left.dateKey.localeCompare(right.dateKey));
}
