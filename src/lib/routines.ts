// Ported from ksetaria-web/src/data/routines.js and
// utils/routines/routineFormUtils.js. A routine is a pattern, not a date: a
// time of day, plus a weekday (weekly), a day of the month (monthly) or a
// month and day (yearly). Its date is worked out on save as the next time it
// comes round, and the API makes its reminder and task from that.

import { CategoryLabel } from '@/lib/dailyLogs';
import {
  createInitialReminderValues,
  formatDateTimeDMY,
  parseReminderTime,
  snapRemindAtMinute,
} from '@/lib/reminders';
import { Subscription, type DailyLogCategory } from '@/lib/types';

export const RoutineType = { Daily: 1, Weekly: 2, Monthly: 3, Yearly: 4 } as const;
export type RoutineTypeValue = (typeof RoutineType)[keyof typeof RoutineType];

/** What the API returns (ksetaria-api routineService mapRoutine). */
export type Routine = {
  id: string;
  name: string;
  description: string;
  type: RoutineTypeValue;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  month: number | null;
  /** DD-MM-YYYY HH:mm: the next time it is due. */
  dueDateTime: string;
  remindAt: string;
  reminderId: string;
  hasReminder: boolean;
  hasTask: boolean;
  taskCategory: DailyLogCategory;
};

export type RoutinePayload = {
  name: string;
  description: string;
  type: number;
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  month: number | null;
  dueDateTime: string;
  hasReminder: boolean;
  remindAt: string | null;
  hasTask: boolean;
  taskCategory: DailyLogCategory;
};

/** Routines are Pro and above; the API refuses Free accounts on its own. */
export function hasRoutinesAccess(subscription: number) {
  return Number(subscription) >= Subscription.Pro;
}

export type RoutineTone = 'daily' | 'weekly' | 'monthly' | 'yearly';

export const ROUTINE_COLUMNS: {
  type: RoutineTypeValue;
  label: string;
  tone: RoutineTone;
  addLabel: string;
  emptyMessage: string;
}[] = [
  {
    type: RoutineType.Daily,
    label: 'Daily',
    tone: 'daily',
    addLabel: 'New Daily Routine',
    emptyMessage: 'No daily routines yet.',
  },
  {
    type: RoutineType.Weekly,
    label: 'Weekly',
    tone: 'weekly',
    addLabel: 'New Weekly Routine',
    emptyMessage: 'No weekly routines yet.',
  },
  {
    type: RoutineType.Monthly,
    label: 'Monthly',
    tone: 'monthly',
    addLabel: 'New Monthly Routine',
    emptyMessage: 'No monthly routines yet.',
  },
  {
    type: RoutineType.Yearly,
    label: 'Yearly',
    tone: 'yearly',
    addLabel: 'New Yearly Routine',
    emptyMessage: 'No yearly routines yet.',
  },
];

export function getRoutineColumn(type: number) {
  return ROUTINE_COLUMNS.find((column) => column.type === Number(type)) ?? ROUTINE_COLUMNS[0];
}

export const ROUTINES_LOCKED_TITLE = 'Routines is a Pro feature';
export const ROUTINES_LOCKED_BODY =
  'Upgrade your Adventurer Pass to set up daily, weekly, monthly and yearly routines, each with its own reminder.';
export const ROUTINES_LOCKED_HINT = 'Open the Adventurer Pass in the sidebar to upgrade.';
export const ROUTINE_SHORT_MONTH_HINT = 'In months without this day, it falls on the last day.';
export const ROUTINE_NAME_MAX_LENGTH = 50;
export const ROUTINE_DESCRIPTION_MAX_LENGTH = 500;

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** ISO numbering, Monday 1 to Sunday 7, as the API counts. */
export const DAY_OF_WEEK_OPTIONS = WEEKDAYS.map((label, index) => ({ value: index + 1, label }));
export const MONTH_OPTIONS = MONTHS.map((label, index) => ({ value: index + 1, label }));
export function dayOfMonthOptions(count = 31) {
  return Array.from({ length: count }, (_, index) => ({
    value: index + 1,
    label: String(index + 1),
  }));
}

/** 29 for February, so a yearly routine can be set on a leap day. */
export function daysInMonth(month: number) {
  return new Date(2024, Number(month), 0).getDate();
}

const TASK_CADENCE: Record<number, string> = {
  [RoutineType.Daily]: 'every day',
  [RoutineType.Weekly]: 'every week on its day',
  [RoutineType.Monthly]: 'every month on its day',
  [RoutineType.Yearly]: 'every year on its date',
};

export function routineTaskHint(type: number, category: DailyLogCategory) {
  return `Adds it to your ${CategoryLabel[category].toLowerCase()} tasks ${
    TASK_CADENCE[Number(type)] ?? 'each time'
  }, due at its time.`;
}

// --- Time -------------------------------------------------------------------

const pad = (value: number) => String(value).padStart(2, '0');

/** JavaScript counts Sunday as 0; the API counts Monday 1 through Sunday 7. */
export const toIsoDayOfWeek = (date: Date) => date.getDay() || 7;

export function toClock(date: Date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function parseClock(clock: string) {
  const match = String(clock ?? '').match(/^(\d{2}):(\d{2})$/);
  return match ? { hours: Number(match[1]), minutes: Number(match[2]) } : null;
}

/** Today at the clock's time, for the time picker. */
export function clockToDate(clock: string) {
  const parsed = parseClock(clock) ?? { hours: 9, minutes: 0 };
  const date = new Date();
  date.setHours(parsed.hours, parsed.minutes, 0, 0);
  return date;
}

export type ClockParts = { hour: number; minute: number; period: 'AM' | 'PM' };

/** The remind-at time as the reminder form's hour, ten-minute and AM/PM selects. */
export function parseClockParts(clock: string): ClockParts {
  const parsed = parseClock(clock) ?? { hours: 0, minutes: 0 };
  return {
    hour: parsed.hours % 12 || 12,
    minute: snapRemindAtMinute(parsed.minutes),
    period: parsed.hours >= 12 ? 'PM' : 'AM',
  };
}

export function buildClockFromParts({ hour, minute, period }: ClockParts) {
  const hour12 = Number(hour) % 12;
  return `${pad(period === 'PM' ? hour12 + 12 : hour12)}:${pad(snapRemindAtMinute(minute))}`;
}

function withClock(date: Date, clock: string) {
  const { hours, minutes } = parseClock(clock) ?? { hours: 0, minutes: 0 };
  const next = new Date(date);
  next.setHours(hours, minutes, 0, 0);
  return next;
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** A day past a shorter month's end (the 31st, 29 February) falls on its last day. */
function onDayOfMonth(year: number, monthIndex: number, dayOfMonth: number) {
  const first = new Date(year, monthIndex, 1);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return new Date(first.getFullYear(), first.getMonth(), Math.min(Number(dayOfMonth), lastDay));
}

type Schedule = {
  type: number;
  dayOfWeek: number;
  dayOfMonth: number;
  month: number;
  dueClock: string;
  remindClock: string | null;
};

function occurrenceDay(routine: Schedule, now: Date, step: number) {
  switch (Number(routine.type)) {
    case RoutineType.Weekly:
      return addDays(now, ((Number(routine.dayOfWeek) - toIsoDayOfWeek(now) + 7) % 7) + step * 7);
    case RoutineType.Monthly:
      return onDayOfMonth(now.getFullYear(), now.getMonth() + step, routine.dayOfMonth);
    case RoutineType.Yearly:
      return onDayOfMonth(now.getFullYear() + step, Number(routine.month) - 1, routine.dayOfMonth);
    default:
      return addDays(now, step);
  }
}

/**
 * The next due and remind-at instants. The reminder goes out on the due day,
 * or the day before when its time is later than the due time (a 9 PM
 * reminder for a 7 AM routine). An occurrence that has gone by, or whose
 * reminder would have, is skipped for the one after it.
 */
export function nextRoutineOccurrence(routine: Schedule, now = new Date()) {
  const remindFor = (due: Date) => {
    if (!routine.remindClock) return null;
    const remind = withClock(due, routine.remindClock);
    return remind > due ? addDays(remind, -1) : remind;
  };
  let step = 0;
  let due = withClock(occurrenceDay(routine, now, step), routine.dueClock);
  while (due <= now || (routine.remindClock && (remindFor(due) as Date) < now)) {
    step += 1;
    due = withClock(occurrenceDay(routine, now, step), routine.dueClock);
  }
  return { due, remind: remindFor(due) };
}

// --- The form ------------------------------------------------------------------

export type RoutineFormValues = {
  name: string;
  description: string;
  type: RoutineTypeValue;
  dayOfWeek: number;
  dayOfMonth: number;
  month: number;
  hasReminder: boolean;
  hasTask: boolean;
  taskCategory: DailyLogCategory;
  /** HH:mm */
  dueClock: string;
  /** HH:mm, on the ten minutes */
  remindClock: string;
};

function formValues(
  base: Pick<RoutineFormValues, 'name' | 'description' | 'type' | 'hasReminder' | 'hasTask'> & {
    dayOfWeek?: number | null;
    dayOfMonth?: number | null;
    month?: number | null;
    taskCategory?: DailyLogCategory;
    due: Date;
    remind: Date;
  }
): RoutineFormValues {
  return {
    name: base.name,
    description: base.description,
    type: base.type,
    dayOfWeek: Number(base.dayOfWeek) || toIsoDayOfWeek(base.due),
    dayOfMonth: Number(base.dayOfMonth) || base.due.getDate(),
    month: Number(base.month) || base.due.getMonth() + 1,
    hasReminder: base.hasReminder,
    hasTask: base.hasTask,
    taskCategory: base.taskCategory ?? 'personal_tasks',
    dueClock: toClock(base.due),
    remindClock: buildClockFromParts(parseClockParts(toClock(base.remind))),
  };
}

/** A reminder form's defaults: due an hour from now, reminded half an hour before. */
export function createInitialRoutineValues(type: RoutineTypeValue): RoutineFormValues {
  const { dueTime, remindAt } = createInitialReminderValues();
  return formValues({
    name: '',
    description: '',
    type,
    hasReminder: false,
    hasTask: false,
    due: dueTime,
    remind: remindAt,
  });
}

/** Without a reminder, the form offers half an hour before, for when it's switched on. */
export function routineValuesFromRoutine(routine: Routine): RoutineFormValues {
  const due = parseReminderTime(routine.dueDateTime) ?? new Date();
  const hasReminder = Boolean(routine.reminderId);
  const remind =
    (hasReminder ? parseReminderTime(routine.remindAt) : null) ??
    new Date(due.getTime() - 30 * 60 * 1000);
  return formValues({
    name: routine.name ?? '',
    description: routine.description ?? '',
    type: (Number(routine.type) || RoutineType.Daily) as RoutineTypeValue,
    dayOfWeek: routine.dayOfWeek,
    dayOfMonth: routine.dayOfMonth,
    month: routine.month,
    hasReminder,
    hasTask: Boolean(routine.hasTask),
    taskCategory: routine.taskCategory,
    due,
    remind,
  });
}

export function validateRoutineForm(values: RoutineFormValues): string | null {
  if (!values.name.trim()) return 'Give the routine a name.';
  if (!values.dueClock) return 'Please choose a due time.';
  if (values.hasReminder && !values.remindClock) return 'Please choose a remind-at time.';
  return null;
}

export function toRoutinePayload(values: RoutineFormValues, now = new Date()): RoutinePayload {
  const type = Number(values.type);
  const { due, remind } = nextRoutineOccurrence(
    { ...values, remindClock: values.hasReminder ? values.remindClock : null },
    now
  );
  return {
    name: values.name.trim(),
    description: values.description.trim(),
    type,
    dayOfWeek: type === RoutineType.Weekly ? Number(values.dayOfWeek) : null,
    dayOfMonth:
      type === RoutineType.Monthly || type === RoutineType.Yearly
        ? Number(values.dayOfMonth)
        : null,
    month: type === RoutineType.Yearly ? Number(values.month) : null,
    dueDateTime: formatDateTimeDMY(due),
    hasReminder: values.hasReminder,
    remindAt: remind ? formatDateTimeDMY(remind) : null,
    hasTask: values.hasTask,
    taskCategory: values.taskCategory,
  };
}

// --- The list --------------------------------------------------------------------

function formatClock12h(date: Date) {
  const hours = date.getHours();
  return `${hours % 12 || 12}:${pad(date.getMinutes())} ${hours >= 12 ? 'PM' : 'AM'}`;
}

function formatOrdinal(day: number) {
  const lastTwo = day % 100;
  const suffix =
    lastTwo >= 11 && lastTwo <= 13
      ? 'th'
      : (({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[day % 10] ?? 'th');
  return `${day}${suffix}`;
}

/**
 * When it's due, as short as its column allows: "8:30 AM" (daily), "Mon"
 * (weekly), "15th" (monthly) or "15 Mar" (yearly), then the time.
 */
export function routineScheduleParts(routine: Routine): { day: string; time: string } {
  const due = parseReminderTime(routine.dueDateTime);
  if (!due) return { day: '', time: '' };
  const time = formatClock12h(due);
  switch (Number(routine.type)) {
    case RoutineType.Daily:
      return { day: '', time };
    case RoutineType.Weekly:
      return {
        day: (WEEKDAYS[(routine.dayOfWeek ?? toIsoDayOfWeek(due)) - 1] ?? '').slice(0, 3),
        time,
      };
    case RoutineType.Monthly:
      return { day: formatOrdinal(due.getDate()), time };
    default:
      return { day: `${due.getDate()} ${MONTHS[due.getMonth()].slice(0, 3)}`, time };
  }
}

export function formatRoutineSchedule(routine: Routine) {
  const { day, time } = routineScheduleParts(routine);
  return day ? `${day} ${time}` : time;
}

export function describeRoutineRemind(routine: Routine) {
  const remind = parseReminderTime(routine.remindAt);
  if (!remind) return '';
  const due = parseReminderTime(routine.dueDateTime);
  const isDayBefore = due && remind.toDateString() !== due.toDateString();
  return isDayBefore ? `${formatClock12h(remind)}, the day before` : formatClock12h(remind);
}

const DAY_PARTS = [
  { part: 'morning', from: 5 },
  { part: 'afternoon', from: 12 },
  { part: 'early-evening', from: 17 },
  { part: 'evening', from: 19 },
  { part: 'night', from: 22 },
] as const;

/** The part of the day a daily routine falls in; null for other cadences. */
function routineDayPart(routine: Routine) {
  const due = parseReminderTime(routine.dueDateTime);
  if (!due || Number(routine.type) !== RoutineType.Daily) return null;
  const hour = due.getHours();
  return [...DAY_PARTS].reverse().find(({ from }) => hour >= from)?.part ?? 'night';
}

/** themes/noir/routines.css */
export const ROUTINE_COLUMN_TONE: Record<RoutineTone, { color: string; soft: string }> = {
  daily: { color: '#fb923c', soft: 'rgba(251, 146, 60, 0.14)' },
  weekly: { color: '#60a5fa', soft: 'rgba(96, 165, 250, 0.16)' },
  monthly: { color: '#4ade80', soft: 'rgba(74, 222, 128, 0.14)' },
  yearly: { color: '#facc15', soft: 'rgba(250, 204, 21, 0.14)' },
};

const DAY_PART_COLOR = {
  morning: '#fef08a',
  afternoon: '#facc15',
  'early-evening': '#fb923c',
  evening: '#60a5fa',
  night: '#6366f1',
};

const WEEKDAY_COLOR = ['#f87171', '#fb923c', '#facc15', '#4ade80', '#2dd4bf', '#60a5fa', '#c084fc'];

/**
 * A row's colour: daily by the part of the day, weekly by weekday, monthly
 * by day of the month round the colour wheel, yearly by month (winter blue in
 * January through summer yellow back to blue).
 */
export function routineRowTone(routine: Routine, fallback: string) {
  const due = parseReminderTime(routine.dueDateTime);
  if (due && Number(routine.type) === RoutineType.Monthly) {
    return `hsl(${Math.round(((due.getDate() - 1) * 360) / 31)}, 85%, 68%)`;
  }
  if (due && Number(routine.type) === RoutineType.Yearly) {
    return `hsl(${(210 - due.getMonth() * 30 + 360) % 360}, 85%, 68%)`;
  }
  const part = routineDayPart(routine);
  if (part) return DAY_PART_COLOR[part];
  return routine.dayOfWeek ? (WEEKDAY_COLOR[routine.dayOfWeek - 1] ?? fallback) : fallback;
}

/** The block a row joins: its weekday, date, month, or a daily one's part of the day. */
function routineGroupKey(routine: Routine) {
  if (Number(routine.type) === RoutineType.Yearly) {
    const due = parseReminderTime(routine.dueDateTime);
    return due ? `month-${due.getMonth() + 1}` : '';
  }
  return routineScheduleParts(routine).day || routineDayPart(routine) || '';
}

export type RoutineRow = {
  routine: Routine;
  day: string;
  time: string;
  isGroupStart: boolean;
  isGroupEnd: boolean;
  /** The same day as the row above, left off as a timetable would. */
  isDayRepeated: boolean;
};

export function toRoutineRows(routines: Routine[]): RoutineRow[] {
  const rows = routines.map((routine) => ({
    routine,
    ...routineScheduleParts(routine),
    key: routineGroupKey(routine),
  }));
  return rows.map(({ key, ...row }, index) => ({
    ...row,
    isGroupStart: index === 0 || rows[index - 1].key !== key,
    isGroupEnd: index === rows.length - 1 || rows[index + 1].key !== key,
    isDayRepeated: index > 0 && rows[index - 1].day === row.day,
  }));
}

export function routineMatchesSearch(routine: Routine, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return `${routine.name ?? ''} ${routine.description ?? ''}`.toLowerCase().includes(needle);
}

function cyclePosition(routine: Routine, due: Date) {
  switch (Number(routine.type)) {
    case RoutineType.Weekly:
      return Number(routine.dayOfWeek) || toIsoDayOfWeek(due);
    case RoutineType.Monthly:
      return due.getDate();
    case RoutineType.Yearly:
      return (due.getMonth() + 1) * 100 + due.getDate();
    default:
      return 0;
  }
}

/** Through the cycle (weekday, day of the month, date), then by time. */
export function compareRoutines(left: Routine, right: Routine) {
  const dueLeft = parseReminderTime(left.dueDateTime);
  const dueRight = parseReminderTime(right.dueDateTime);
  if (!dueLeft || !dueRight) return dueLeft ? -1 : dueRight ? 1 : 0;
  const minutes = (date: Date) => date.getHours() * 60 + date.getMinutes();
  return (
    cyclePosition(left, dueLeft) - cyclePosition(right, dueRight) ||
    minutes(dueLeft) - minutes(dueRight)
  );
}
