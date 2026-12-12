import type { FamiliarDialogs, FamiliarExpression } from '@/lib/familiar';
import type { Routine } from '@/lib/routines';
import { parseReminderTime } from '@/lib/reminders';
import { ReminderStatus, TaskStatus, type DailyLog, type Reminder } from '@/lib/types';

/*
 * Choosing what a familiar says, from its dialogs (served by the API with the
 * familiar) and the user's day, after ksetaria-web's familiarDialogs.js.
 * Lines are templates with {placeholders}; a line whose placeholders cannot
 * all be filled is never said.
 */

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const REMINDER_DUE_BEFORE_MIN = 5;
const REMINDER_DUE_AFTER_MIN = 30;
const HOLIDAY_SOON_DAYS = 14;
const HOLIDAY_WINDOW_DAYS = 30;

type Lines = string[] | undefined;
type GreetingPeriod = {
  fromHour: number;
  toHour: number;
  expression?: FamiliarExpression;
  lines: string[];
};
type Dialogs = FamiliarDialogs & {
  greetings?: Record<string, GreetingPeriod>;
  tapped?: { expression?: FamiliarExpression; lines?: string[] };
  chatGreetings?: string[];
  quotes?: string[];
  tasks?: Record<'notStarted' | 'inProgress' | 'done' | 'blocked', Lines>;
  routines?: Record<'upcoming' | 'snoozed', Lines>;
  reminders?: Partial<Record<'upcoming' | 'due' | 'completed', Lines>>;
  holidays?: Record<'upcoming' | 'multipleUpcoming' | 'remainingThisYear' | 'none', Lines>;
};

export type DayContext = {
  now: Date;
  tasks: DailyLog[];
  reminders: Reminder[];
  routines: Routine[];
  /** Every holiday still to come this year, soonest first; null while loading. */
  holidays: { dateKey: string; name: string }[] | null;
};

const TASK_STATUS_KEYS: Record<number, 'notStarted' | 'inProgress' | 'done' | 'blocked'> = {
  [TaskStatus.NotStarted]: 'notStarted',
  [TaskStatus.InProgress]: 'inProgress',
  [TaskStatus.Done]: 'done',
  [TaskStatus.Blocked]: 'blocked',
};

const pickRandom = <T>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];

/** Names of the user's things go in single quotes, so they read as names. */
const QUOTED_PLACEHOLDERS = new Set(['task', 'routine', 'reminder', 'holiday']);

export function fillDialogLine(template: string, values: Record<string, unknown> = {}) {
  let isComplete = true;
  const line = String(template).replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key];
    if (value === undefined || value === null || String(value).trim() === '') {
      isComplete = false;
      return match;
    }
    const text = String(value).trim();
    return QUOTED_PLACEHOLDERS.has(key) ? `'${text}'` : text;
  });
  return isComplete ? line : null;
}

export function pickIntroduction(dialogs: Dialogs | undefined, nickname: string) {
  return dialogs?.introduction ? fillDialogLine(dialogs.introduction, { nickname }) : null;
}

/** The greeting for this time of day, with the face it is said with. */
export function pickGreeting(dialogs: Dialogs | undefined, now: Date, nickname: string) {
  const hour = now.getHours();
  const period = Object.values(dialogs?.greetings ?? {}).find(({ fromHour, toHour }) =>
    fromHour <= toHour ? hour >= fromHour && hour < toHour : hour >= fromHour || hour < toHour
  );
  if (!period?.lines?.length) return null;
  const text = fillDialogLine(pickRandom(period.lines), { nickname });
  return text ? { text, expression: period.expression ?? 'normal' } : null;
}

/** Every line it may say when tapped, and the face it says them with. */
export function tapLines(dialogs: Dialogs | undefined) {
  return {
    lines: dialogs?.tapped?.lines ?? [],
    expression: dialogs?.tapped?.expression ?? ('normal' as FamiliarExpression),
  };
}

/** What it says when tapped, with the face it says it with. */
export function pickTapLine(dialogs: Dialogs | undefined) {
  const { lines, expression } = tapLines(dialogs);
  return lines.length ? { text: pickRandom(lines), expression } : null;
}

/** Said on opening the chat when its own lines haven't arrived (or the server has none). */
const DEFAULT_CHAT_GREETINGS = ['How can I help you, {nickname}?'];

/** What it says each time its chat is opened: one of its own lines, else the default. */
export function pickChatGreeting(dialogs: Dialogs | undefined, nickname: string) {
  const lines = dialogs?.chatGreetings?.length ? dialogs.chatGreetings : DEFAULT_CHAT_GREETINGS;
  return fillDialogLine(pickRandom(lines), { nickname });
}

// --- Topics: the lines each could say right now, filled, or [] -------------------------

function quoteLines(dialogs: Dialogs) {
  return dialogs.quotes ?? [];
}

// Done tasks and sent reminders aren't remarked on: said a minute or hours
// later, their praise would sound like a reply to something just done.
function taskLines(dialogs: Dialogs, { tasks }: DayContext) {
  const named = tasks.filter(
    (task) => String(task.task ?? '').trim() && Number(task.status) !== TaskStatus.Done
  );
  if (!named.length) return [];
  const task = pickRandom(named);
  const lines = dialogs.tasks?.[TASK_STATUS_KEYS[Number(task.status)]] ?? [];
  return lines.map((line) => fillDialogLine(line, { task: task.task }));
}

function reminderState(reminder: Reminder | undefined, now: Date) {
  const dueAt = reminder ? parseReminderTime(reminder.dueTime) : null;
  if (!reminder || !dueAt || dueAt.toDateString() !== now.toDateString()) return null;
  const status = Number(reminder.status);
  if (status === ReminderStatus.Sent) return 'completed';
  if (status === ReminderStatus.Snooze) return 'snoozed';
  const minutesUntil = (dueAt.getTime() - now.getTime()) / MINUTE_MS;
  if (minutesUntil <= REMINDER_DUE_BEFORE_MIN && minutesUntil >= -REMINDER_DUE_AFTER_MIN) {
    return 'due';
  }
  return minutesUntil > 0 ? 'upcoming' : null;
}

function routineLines(dialogs: Dialogs, { routines, reminders, now }: DayContext) {
  const byId = new Map(reminders.map((reminder) => [reminder.id, reminder]));
  const candidates = routines.flatMap((routine) => {
    const state = reminderState(byId.get(routine.reminderId), now);
    const key =
      state === 'snoozed' ? 'snoozed' : state === 'upcoming' || state === 'due' ? 'upcoming' : null;
    return key && String(routine.name ?? '').trim() ? [{ routine, key }] : [];
  });
  if (!candidates.length) return [];
  const { routine, key } = pickRandom(candidates);
  return (dialogs.routines?.[key as 'upcoming' | 'snoozed'] ?? []).map((line) =>
    fillDialogLine(line, { routine: routine.name })
  );
}

function reminderLines(dialogs: Dialogs, { routines, reminders, now }: DayContext) {
  const routineReminderIds = new Set(routines.map((routine) => routine.reminderId).filter(Boolean));
  const candidates = reminders.flatMap((reminder) => {
    if (routineReminderIds.has(reminder.id)) return [];
    const state = reminderState(reminder, now);
    if (state !== 'upcoming' && state !== 'due') return [];
    return dialogs.reminders?.[state] ? [{ reminder, state: state as 'upcoming' | 'due' }] : [];
  });
  if (!candidates.length) return [];
  const { reminder, state } = pickRandom(candidates);
  return (dialogs.reminders?.[state] ?? []).map((line) =>
    fillDialogLine(line, { reminder: reminder.reminder })
  );
}

function daysUntil(dateKey: string, now: Date) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((new Date(year, month - 1, day).getTime() - startOfToday.getTime()) / DAY_MS);
}

function holidayLines(dialogs: Dialogs, { holidays, now }: DayContext): (string | null)[] {
  if (!holidays || !dialogs.holidays) return [];
  const { upcoming, multipleUpcoming, remainingThisYear, none } = dialogs.holidays;
  if (!holidays.length) return none ?? [];
  const soon = holidays.filter((holiday) => daysUntil(holiday.dateKey, now) <= HOLIDAY_SOON_DAYS);
  const inWindow = holidays.filter(
    (holiday) => daysUntil(holiday.dateKey, now) <= HOLIDAY_WINDOW_DAYS
  );
  const cases: (string | null)[][] = [];
  if (soon.length && upcoming) {
    cases.push(upcoming.map((line) => fillDialogLine(line, { holiday: soon[0].name })));
  }
  if (inWindow.length >= 2 && multipleUpcoming) {
    cases.push(
      multipleUpcoming.map((line) => fillDialogLine(line, { holidayCount: inWindow.length }))
    );
  }
  if (remainingThisYear) {
    cases.push(
      remainingThisYear.map((line) => fillDialogLine(line, { remainingHolidays: holidays.length }))
    );
  }
  return cases.length ? pickRandom(cases) : [];
}

const TOPICS = [quoteLines, taskLines, routineLines, reminderLines, holidayLines];

/** A passing remark: a topic with something to say, then a line of it, not `lastLine` if possible. */
export function pickAmbientLine(
  dialogs: Dialogs | undefined,
  context: DayContext,
  lastLine: string | null
) {
  if (!dialogs) return null;
  const topics = TOPICS.map((getLines) =>
    (getLines(dialogs, context) as (string | null)[]).filter((line): line is string =>
      Boolean(line)
    )
  ).filter((lines) => lines.length);
  if (!topics.length) return null;
  const lines = pickRandom(topics);
  const fresh = lines.filter((line) => line !== lastLine);
  return pickRandom(fresh.length ? fresh : lines);
}
