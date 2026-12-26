// Ported from ksetaria-web/src/utils/dailyLog/dailyLogMappers.js and
// utils/common.js, so the app sorts, labels and saves logs the way the web does.

import {
  DAILY_LOG_CATEGORIES,
  Priority,
  TaskStatus,
  type DailyLog,
  type DailyLogCategory,
  type DailyLogPayload,
  type TaskStatusValue,
} from '@/lib/types';

export const CategoryLabel: Record<DailyLogCategory, string> = {
  work_tasks: 'Work',
  school_tasks: 'School',
  personal_tasks: 'Personal',
};

export const StatusLabel: Record<TaskStatusValue, string> = {
  [TaskStatus.NotStarted]: 'Not Started',
  [TaskStatus.InProgress]: 'In Progress',
  [TaskStatus.Done]: 'Done',
  [TaskStatus.Blocked]: 'Blocked',
};

export const STATUS_OPTIONS: TaskStatusValue[] = [
  TaskStatus.NotStarted,
  TaskStatus.InProgress,
  TaskStatus.Done,
  TaskStatus.Blocked,
];

export const PriorityLabel: Record<number, string> = {
  [Priority.Low]: 'Low',
  [Priority.Medium]: 'Medium',
  [Priority.High]: 'High',
  [Priority.Critical]: 'Critical',
};

export const PRIORITY_OPTIONS = [Priority.Low, Priority.Medium, Priority.High, Priority.Critical];

/** Remarks limit enforced by the API. */
export const REMARKS_MAX_LENGTH = 200;

// --- Dates ----------------------------------------------------------------

const pad = (value: number) => String(value).padStart(2, '0');

/** YYYY-MM-DD in the device's local time, as the web's getTodayIsoDate. */
export function toDateKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(key: string, days: number): string {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

/** The API's deadline format, DD-MM-YYYY HH:mm. */
export function toDeadlineString(date: Date): string {
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function parseDeadline(value: string): Date | null {
  const match = String(value ?? '')
    .trim()
    .match(/^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2})$/);
  if (!match) return null;
  const [, day, month, year, hour, minute] = match.map(Number);
  return new Date(year, month - 1, day, hour, minute);
}

/**
 * A date as the web's table shows it (reminderTableFormat formatDueDateLine):
 * "Today", "Yesterday", "Tomorrow", otherwise "Dec 3, 2026".
 */
export function formatDueDateLine(key: string, today = toDateKey()): string {
  if (!key) return '—';
  if (key === today) return 'Today';
  if (key === addDays(today, -1)) return 'Yesterday';
  if (key === addDays(today, 1)) return 'Tomorrow';
  return parseDateKey(key).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** "03-12-2026 9:30 PM", the web's deadline display (formatDateTimeDMY12h). */
export function formatDeadline12h(value: string): string {
  const date = parseDeadline(value);
  if (!date) return '';
  const hours = date.getHours();
  const period = hours >= 12 ? 'PM' : 'AM';
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()} ${
    hours % 12 || 12
  }:${pad(date.getMinutes())} ${period}`;
}

// --- Rows -----------------------------------------------------------------

/** Task, remarks and reference, as the web's dailyLogSearch searches them. */
export function dailyLogMatchesSearch(log: DailyLog, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [log.task, log.remarks, log.reference].join('\n').toLowerCase().includes(needle);
}

function categorySortIndex(category: DailyLogCategory) {
  const index = DAILY_LOG_CATEGORIES.indexOf(category);
  return index < 0 ? DAILY_LOG_CATEGORIES.length : index;
}

/**
 * Newest date first. Within a date, the logs the user dragged into an order,
 * then the rest: Work, School, Personal, oldest created first. The API's
 * compareWithinDate must match, or a drop lands somewhere else than shown.
 */
export function compareDailyLogs(left: DailyLog, right: DailyLog): number {
  const byDate = right.date.localeCompare(left.date);
  if (byDate !== 0) return byDate;

  const leftOrder = left.order ?? null;
  const rightOrder = right.order ?? null;
  if (leftOrder !== rightOrder) {
    if (leftOrder === null) return 1;
    if (rightOrder === null) return -1;
    return leftOrder - rightOrder;
  }

  const byCategory = categorySortIndex(left.category) - categorySortIndex(right.category);
  if (byCategory !== 0) return byCategory;

  const byCreated = (Date.parse(left.createdOn) || 0) - (Date.parse(right.createdOn) || 0);
  if (byCreated !== 0) return byCreated;

  return left.id.localeCompare(right.id);
}

export type DailyLogFormValues = {
  category: DailyLogCategory;
  date: string;
  task: string;
  priority: number;
  deadline: string;
  status: TaskStatusValue;
  remarks: string;
  reference: string;
};

export function createInitialFormValues(
  date = toDateKey(),
  category: DailyLogCategory = 'work_tasks'
): DailyLogFormValues {
  return {
    category,
    date,
    task: '',
    priority: 0,
    deadline: '',
    status: TaskStatus.NotStarted,
    remarks: '',
    reference: '',
  };
}

export function formValuesFromLog(log: DailyLog): DailyLogFormValues {
  return {
    category: log.category,
    date: log.date,
    task: log.task ?? '',
    priority: Number(log.priority) > 0 ? Number(log.priority) : 0,
    deadline: parseDeadline(log.deadline) ? log.deadline : '',
    status: (Number(log.status) || TaskStatus.NotStarted) as TaskStatusValue,
    remarks: log.remarks ?? '',
    reference: log.reference ?? '',
  };
}

/** ksetaria-web/src/utils/dailyLog/dailyLogValidation.js */
export const TASK_TITLE_MAX_LENGTH = 1000;

/** Same checks and wording as the web's card, before a round trip. */
export function validateForm(values: DailyLogFormValues): string | null {
  const task = values.task.trim();
  if (!task) return 'Enter the task';
  if (task.length > TASK_TITLE_MAX_LENGTH) {
    return `Task must be ${TASK_TITLE_MAX_LENGTH} characters or fewer.`;
  }
  if (values.remarks.length > REMARKS_MAX_LENGTH) {
    return `Remarks must be ${REMARKS_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

export function toPayload(values: DailyLogFormValues): DailyLogPayload {
  return {
    category: values.category,
    date: values.date || toDateKey(),
    task: values.task.trim(),
    priority: Number(values.priority) || 0,
    deadline: values.deadline,
    status: values.status,
    remarks: values.remarks.trim(),
    reference: values.reference.trim(),
  };
}

/** The log's own values again: what duplicating it saves. */
export function duplicatePayload(log: DailyLog): DailyLogPayload {
  return {
    category: log.category,
    date: log.date,
    task: log.task,
    priority: Number(log.priority) || 0,
    deadline: log.deadline ?? '',
    status: log.status,
    remarks: log.remarks ?? '',
    reference: log.reference ?? '',
  };
}

// --- Dragging --------------------------------------------------------------

/** Where a dragged log goes: right before or after another one, on its date. */
export type DailyLogDrop = { date: string; neighborId: string; side: 'before' | 'after' };

/**
 * The list with a log moved to where it was dropped. Null when that is where
 * it already is, or when the log it was dropped next to is not in the list.
 */
export function moveDailyLogInList(
  logs: DailyLog[],
  id: string,
  { date, neighborId, side }: DailyLogDrop
): DailyLog[] | null {
  const from = logs.findIndex((log) => log.id === id);
  if (from < 0 || neighborId === id) return null;
  const rest = logs.filter((log) => log.id !== id);
  const neighbor = rest.findIndex((log) => log.id === neighborId);
  if (neighbor < 0) return null;
  const to = side === 'before' ? neighbor : neighbor + 1;
  if (to === from && logs[from].date === date) return null;
  rest.splice(to, 0, { ...logs[from], date });
  return rest;
}

/** The list as drawn, top to bottom: each date's heading, then its logs. */
export type DailyLogEntry = { date: string; id: string | null };

export function dailyLogEntries(logs: DailyLog[]): DailyLogEntry[] {
  return logs.flatMap((log, index) => [
    ...(logs[index - 1]?.date === log.date ? [] : [{ date: log.date, id: null }]),
    { date: log.date, id: log.id },
  ]);
}

/**
 * Where a log lands when it takes the place of the entry at `to`, the ones
 * between closing up behind it. Null when it stays where it is.
 */
export function dropOnEntry(
  entries: DailyLogEntry[],
  id: string,
  to: number
): (DailyLogDrop & { to: number }) | null {
  const from = entries.findIndex((entry) => entry.id === id);
  // Nothing goes above the first heading.
  const place = Math.max(to, 1);
  if (from < 0 || place === from) return null;
  const rest = entries.filter((entry) => entry.id !== id);
  const above = rest[place - 1];
  if (!above) return null;
  if (above.id) return { date: above.date, neighborId: above.id, side: 'after', to: place };
  const below = rest[place];
  if (!below?.id) return null;
  return { date: above.date, neighborId: below.id, side: 'before', to: place };
}
