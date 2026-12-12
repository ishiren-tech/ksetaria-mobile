// Ported from ksetaria-web/src/utils/calendar/calendarUtils.js,
// customHolidays.js and calendarHolidays.js: the month grid, the holiday
// lists, the user's own holidays (a day or a span) and their form.

import { parseDateKey, toDateKey } from '@/lib/dailyLogs';
import { eachDateKeyInRange, formatHolidayListDate } from '@/lib/holidays';
import { parseReminderTime } from '@/lib/reminders';
import type { CustomHoliday, DailyLog, Reminder } from '@/lib/types';

export const CALENDAR_WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const ADD_HOLIDAY_BUTTON_LABEL = 'Holiday';
export const ADD_HOLIDAY_SUBMIT_LABEL = 'Add Holiday';
export const EDIT_HOLIDAY_BUTTON_LABEL = 'Save Holiday';
export const ADD_HOLIDAY_LABEL = 'Add Your Holiday!';
export const EDIT_HOLIDAY_LABEL = 'Edit Your Holiday';
export const HOLIDAY_DETAILS_LABEL = 'Holiday Details';

export type VisibleMonth = { year: number; month: number };

export function isWeekend(date: Date) {
  const day = date.getDay();
  return day === 0 || day === 6;
}

export function isSameDay(left: Date, right: Date) {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  );
}

export function formatMonthTitle(year: number, month: number) {
  return new Date(year, month, 1).toLocaleString(undefined, { month: 'long', year: 'numeric' });
}

/** "Thursday, 3 Dec 2026": the phone's short month. */
export function formatSelectedDayLabel(date: Date) {
  return date.toLocaleString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export type CalendarCell = {
  date: Date;
  dateKey: string;
  day: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
  isHoliday: boolean;
  isCustomHoliday: boolean;
  holidayName: string | null;
};

/** Six weeks from the Sunday on or before the 1st. */
export function buildMonthGrid(
  year: number,
  month: number,
  today: Date,
  holidayByDateKey: Record<string, string>,
  customHolidayDateKeys: Set<string>
): CalendarCell[][] {
  const start = new Date(year, month, 1);
  start.setDate(start.getDate() - start.getDay());
  const weeks: CalendarCell[][] = [];
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const dateKey = toDateKey(date);
    const holidayName = holidayByDateKey[dateKey] ?? null;
    if (index % 7 === 0) weeks.push([]);
    weeks[weeks.length - 1].push({
      date,
      dateKey,
      day: date.getDate(),
      isCurrentMonth: date.getMonth() === month,
      isToday: isSameDay(date, today),
      isWeekend: isWeekend(date),
      isHoliday: Boolean(holidayName),
      isCustomHoliday: customHolidayDateKeys.has(dateKey),
      holidayName,
    });
  }
  return weeks;
}

export function buildDayAccessibilityLabel(cell: CalendarCell) {
  return [
    cell.date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' }),
    cell.holidayName,
    cell.isWeekend ? 'Weekend' : null,
    cell.isToday ? 'Today' : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/** The selected day follows the month being paged to: today, or the same date. */
export function clampSelectedDateToMonth(date: Date, year: number, month: number, today: Date) {
  if (date.getFullYear() === year && date.getMonth() === month) return date;
  if (today.getFullYear() === year && today.getMonth() === month) return new Date(today);
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(date.getDate(), lastDay));
}

/** The years the grid can show (a December or January spills over), plus this year and next. */
export function holidayYearsForCalendar(year: number, month: number, today: Date): number[] {
  const years = new Set([year, today.getFullYear(), today.getFullYear() + 1]);
  if (month === 0) years.add(year - 1);
  if (month === 11) years.add(year + 1);
  return [...years].sort();
}

// --- Holiday lists ----------------------------------------------------------

export type HolidayRow = { dateKey: string; name: string; dateLabel: string };

function toRows(entries: [string, string][]): HolidayRow[] {
  return entries
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([dateKey, name]) => ({ dateKey, name, dateLabel: formatHolidayListDate(dateKey) }));
}

export function getHolidaysInYear(byDate: Record<string, string>, year: number) {
  return toRows(Object.entries(byDate).filter(([key]) => key.startsWith(`${year}-`)));
}

/** From today in this year, the whole of a later year, nothing for a past one. */
export function getUpcomingHolidaysInYear(
  byDate: Record<string, string>,
  year: number,
  today: Date
) {
  const currentYear = today.getFullYear();
  if (year < currentYear) return [];
  const fromKey = year > currentYear ? `${year}-01-01` : toDateKey(today);
  return toRows(
    Object.entries(byDate).filter(([key]) => key.startsWith(`${year}-`) && key >= fromKey)
  );
}

// --- The user's own holidays -------------------------------------------------

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** A holiday with its dates in order, or null when it has no name or dates. */
export function normalizeCustomHoliday(entry: CustomHoliday): CustomHoliday | null {
  const name = String(entry.name ?? '').trim();
  const dateFrom = String(entry.dateFrom ?? '').trim();
  const dateTo = String(entry.dateTo ?? dateFrom).trim();
  if (!name || !DATE_KEY.test(dateFrom) || !DATE_KEY.test(dateTo)) return null;
  const [from, to] = dateFrom <= dateTo ? [dateFrom, dateTo] : [dateTo, dateFrom];
  return {
    id: entry.id,
    name,
    dateFrom: from,
    dateTo: to,
    notes: String(entry.notes ?? '').trim(),
  };
}

export function normalizeCustomHolidays(entries: CustomHoliday[]): CustomHoliday[] {
  return entries.map(normalizeCustomHoliday).filter((entry) => entry != null);
}

export function customHolidaysToDateMap(entries: CustomHoliday[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const entry of entries) {
    for (const key of eachDateKeyInRange(entry.dateFrom, entry.dateTo)) map[key] = entry.name;
  }
  return map;
}

export function findCustomHolidayOnDate(entries: CustomHoliday[], dateKey: string) {
  return entries.find((entry) => dateKey >= entry.dateFrom && dateKey <= entry.dateTo) ?? null;
}

function dayCount(dateFrom: string, dateTo: string) {
  return dateFrom === dateTo ? 1 : eachDateKeyInRange(dateFrom, dateTo).length;
}

/** "Trip Day 2" on the second day of a span; the bare name on a single day. */
export function formatCustomHolidayName(entry: CustomHoliday, dateKey: string) {
  if (dayCount(entry.dateFrom, entry.dateTo) <= 1) return entry.name;
  const index = eachDateKeyInRange(entry.dateFrom, entry.dateTo).indexOf(dateKey);
  return index === -1 ? entry.name : `${entry.name} Day ${index + 1}`;
}

export function formatDurationLabel(dateFrom: string, dateTo: string) {
  if (!DATE_KEY.test(dateFrom) || !DATE_KEY.test(dateTo)) return '';
  const [from, to] = dateFrom <= dateTo ? [dateFrom, dateTo] : [dateTo, dateFrom];
  const count = dayCount(from, to);
  return count === 1 ? 'Duration: 1 day' : `Duration: ${count} days`;
}

export type HolidayFormValues = { name: string; dateFrom: string; dateTo: string; notes: string };

export function holidayFormValues(dateKey: string, entry: CustomHoliday | null): HolidayFormValues {
  return {
    name: entry?.name ?? '',
    dateFrom: entry?.dateFrom ?? dateKey,
    dateTo: entry?.dateTo ?? dateKey,
    notes: entry?.notes ?? '',
  };
}

export function validateHolidayForm(values: HolidayFormValues): string | null {
  if (!values.name.trim()) return 'Enter a holiday name.';
  if (!values.dateFrom || !values.dateTo) return 'Choose both from and to dates.';
  if (values.dateFrom > values.dateTo) return 'To date must be on or after the from date.';
  return null;
}

// --- A day's tasks and reminders ----------------------------------------------

export function groupRemindersByDateKey(reminders: Reminder[]) {
  const grouped: Record<string, { reminder: Reminder; time: number }[]> = {};
  for (const reminder of reminders) {
    const due = parseReminderTime(reminder.dueTime);
    if (!due) continue;
    (grouped[toDateKey(due)] ??= []).push({ reminder, time: due.getTime() });
  }
  return Object.fromEntries(
    Object.entries(grouped).map(([key, items]) => [
      key,
      items.sort((left, right) => left.time - right.time).map((item) => item.reminder),
    ])
  ) as Record<string, Reminder[]>;
}

export function groupTasksByDateKey(tasks: DailyLog[]) {
  const grouped: Record<string, DailyLog[]> = {};
  for (const task of tasks) {
    const key = String(task.date ?? '').trim();
    if (key) (grouped[key] ??= []).push(task);
  }
  for (const items of Object.values(grouped)) {
    items.sort((left, right) => String(left.task).localeCompare(String(right.task)));
  }
  return grouped;
}

export function emptyTasksMessage(date: Date, today: Date) {
  return isSameDay(date, today) ? 'No tasks for today.' : 'No tasks for this day.';
}

export function emptyRemindersMessage(date: Date, today: Date) {
  return isSameDay(date, today) ? 'No reminders for today.' : 'No reminders for this day.';
}

export { parseDateKey, toDateKey };
