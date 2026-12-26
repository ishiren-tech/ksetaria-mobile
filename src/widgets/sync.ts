import { requireOptionalNativeModule } from 'expo';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { toDateKey } from '@/lib/dailyLogs';
import { useDailyLogMonths, useReminderList } from '@/lib/queries';
import { parseReminderTime } from '@/lib/reminders';
import { ReminderStatus, TaskStatus, type DailyLog, type Reminder } from '@/lib/types';

import type { QurinoaProps } from './QurinoaWidget';
import type { TodayOverviewProps } from './TodayOverviewWidget';
import type { TodayRemindersProps } from './TodayRemindersWidget';
import type { TodayTasksProps } from './TodayTasksWidget';

/*
 * Keeps the Home Screen widgets (TodayTasksWidget, TodayRemindersWidget,
 * TodayOverviewWidget) in step with the app: whenever today's logs or reminders load or change, each
 * widget gets a timeline, from now to tomorrow's midnight, so it moves on by
 * itself (the next reminder, a new day) while the app is closed. Every send
 * makes iOS draw a widget's whole timeline again, so `send` keeps them few.
 *
 * Only on iOS, and only in a build with the widgets' native module: the
 * widget modules load lazily, as importing them without it throws.
 */

const MAX_TASKS = 8;
const MAX_REMINDERS = 12;

type PropsFor = {
  tasks: TodayTasksProps;
  reminders: TodayRemindersProps;
  overview: TodayOverviewProps;
  qurinoa: QurinoaProps;
};
type WidgetKey = keyof PropsFor;

type Widgets = Record<WidgetKey, { updateTimeline(entries: unknown[]): void }>;

let widgetsPromise: Promise<Widgets | null> | null = null;

function loadWidgets(): Promise<Widgets | null> {
  if (!widgetsPromise) {
    const native =
      Platform.OS === 'ios'
        ? requireOptionalNativeModule<{ widgetsDirectory?: string }>('ExpoWidgets')
        : null;
    widgetsPromise = native?.widgetsDirectory
      ? Promise.all([
          import('./TodayTasksWidget'),
          import('./TodayRemindersWidget'),
          import('./TodayOverviewWidget'),
          import('./QurinoaWidget'),
        ]).then(([tasks, reminders, overview, qurinoa]) => ({
          tasks: tasks.default,
          reminders: reminders.default,
          overview: overview.default,
          qurinoa: qurinoa.default,
        }))
      : Promise.resolve(null);
  }
  return widgetsPromise;
}

/** Signed out: the widgets ask to open the app, and show nobody's day. */
export async function clearWidgets() {
  try {
    const widgets = await loadWidgets();
    if (!widgets) return;
    const tasks: TodayTasksProps = {
      signedIn: false,
      day: '',
      total: 0,
      done: 0,
      tasks: [],
      next: '',
    };
    const reminders: TodayRemindersProps = {
      signedIn: false,
      day: '',
      items: [],
    };
    send(widgets, 'tasks', [{ date: new Date(), props: tasks }]);
    send(widgets, 'reminders', [{ date: new Date(), props: reminders }]);
    send(widgets, 'qurinoa', [{ date: new Date(), props: {} }]);
    // Its clock still runs.
    const now = new Date();
    send(
      widgets,
      'overview',
      overviewTimeline(now, [], (at) => ({
        signedIn: false,
        day: shortDayLabel(at),
        clock: clockAt(at),
        tasks: { total: 0, done: 0 },
        reminders: { count: 0 },
      }))
    );
    flushWidgets();
  } catch (error) {
    console.warn('Could not clear the widgets', error);
  }
}

// --- Sending ----------------------------------------------------------------------

type Entry = { date: Date; props: PropsFor[WidgetKey] };

/** Several edits in a row reach the widgets as one. */
const SETTLE_MS = 2000;
const DAY = 24 * 60 * 60 * 1000;

/** What each widget was last sent. */
const sent: Partial<Record<WidgetKey, Entry[]>> = {};
/** What is waiting to be sent, and the timer that will send it. */
const waiting = new Map<WidgetKey, { widgets: Widgets; entries: Entry[] }>();
let settling: ReturnType<typeof setTimeout> | null = null;

/** Sends a widget's timeline shortly, or as the app leaves the screen. */
function send<K extends WidgetKey>(
  widgets: Widgets,
  key: K,
  entries: { date: Date; props: PropsFor[K] }[]
) {
  waiting.set(key, { widgets, entries });
  if (settling) clearTimeout(settling);
  settling = setTimeout(flushWidgets, SETTLE_MS);
}

/** Sends what is waiting now, leaving out widgets that already show it. */
function flushWidgets() {
  if (settling) clearTimeout(settling);
  settling = null;
  const now = Date.now();
  for (const [key, { widgets, entries }] of waiting) {
    // An entry that shows what the one before it does is one drawing too many.
    const changes = entries.filter(
      ({ props }, index) =>
        index === 0 || JSON.stringify(props) !== JSON.stringify(entries[index - 1].props)
    );
    if (stillToCome(changes, now) === stillToCome(sent[key] ?? [], now)) continue;
    sent[key] = changes;
    // Past a timeline's last entry iOS keeps asking for a new one, and only the
    // app can make it: so the last entry comes again, far off.
    const last = changes[changes.length - 1];
    const end = { ...last, date: new Date(last.date.getTime() + 30 * DAY) };
    widgets[key].updateTimeline([...changes, end]);
  }
  waiting.clear();
}

/** A timeline from the entry on show at `now`, to compare: its own date no longer matters. */
function stillToCome(entries: Entry[], now: number) {
  const later = entries.findIndex(({ date }) => date.getTime() > now);
  const from = Math.max(0, (later < 0 ? entries.length : later) - 1);
  return JSON.stringify(
    entries.slice(from).map(({ date, props }, index) => [index ? date.getTime() : 0, props])
  );
}

// --- Today, worked out for a given moment -------------------------------------------

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
const dayLabel = (date: Date) =>
  date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
const timeLabel = (date: Date) =>
  date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/** Unfinished first: in progress, not started, blocked, then done. */
const TASK_ORDER: Record<number, number> = {
  [TaskStatus.InProgress]: 0,
  [TaskStatus.NotStarted]: 1,
  [TaskStatus.Blocked]: 2,
  [TaskStatus.Done]: 3,
};

function tasksFor(day: Date, logs: DailyLog[]): TodayTasksProps {
  const key = toDateKey(day);
  const todays = logs.filter((log) => log.date === key);
  const done = todays.filter((log) => log.status === TaskStatus.Done).length;
  const ordered = [...todays].sort(
    (left, right) =>
      (TASK_ORDER[left.status] ?? 9) - (TASK_ORDER[right.status] ?? 9) ||
      left.task.localeCompare(right.task)
  );
  // By deadline, those without one last; then in the list's order.
  const deadline = (log: DailyLog) =>
    parseReminderTime(log.deadline)?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const [next] = ordered
    .filter((log) => log.status !== TaskStatus.Done)
    .sort((left, right) => deadline(left) - deadline(right));
  return {
    signedIn: true,
    day: dayLabel(day),
    total: todays.length,
    done,
    next: next?.task ?? '',
    tasks: ordered.slice(0, MAX_TASKS).map((log) => ({ title: log.task, status: log.status })),
  };
}

type Due = { reminder: Reminder; due: Date };

function remindersFor(day: Date, at: Date, dues: Due[]): TodayRemindersProps {
  const key = toDateKey(day);
  const todays = dues
    .filter(({ due }) => toDateKey(due) === key)
    .slice(0, MAX_REMINDERS)
    .map(({ reminder, due }) => ({
      time: timeLabel(due),
      title: reminder.reminder,
      past: due.getTime() <= at.getTime() || Number(reminder.status) === ReminderStatus.Sent,
    }));
  return { signedIn: true, day: dayLabel(day), items: todays };
}

// --- The Today widget -------------------------------------------------------------

/**
 * Whole days after today the Today widget's timeline runs, so its clock keeps going.
 * Every entry is drawn up front, and iOS blanks a widget that takes too much
 * processor time over it, so this stays short.
 */
const OVERVIEW_DAYS = 3;
const HOUR = 60 * 60 * 1000;

const shortDayLabel = (date: Date) =>
  date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

/**
 * The Today widget's clock from the hour that `at` is in: a timer that has
 * counted the 12-hour clock's hour by the start of it (12 for midnight and
 * noon), so it reads "h:mm:ss" and the widget cuts the seconds off.
 */
function clockAt(at: Date): TodayOverviewProps['clock'] {
  const hour = at.getHours();
  const shown = hour % 12 || 12;
  // Counted back rather than set: setting an hour that comes twice (clocks going back) picks the first.
  const hourStart =
    at.getTime() - (at.getMinutes() * 60 + at.getSeconds()) * 1000 - at.getMilliseconds();
  return {
    start: hourStart - shown * HOUR,
    digits: shown >= 10 ? 2 : 1,
    period: hour < 12 ? 'AM' : 'PM',
  };
}

/**
 * Now, then every due time and every hour (real hours, so a daylight-saving
 * change is just another) at which the timer can't carry on by itself: it
 * starts again at one, shows another digit at ten, and turns AM or PM.
 */
function overviewTimeline(now: Date, dues: Due[], propsAt: (at: Date) => TodayOverviewProps) {
  // To a midnight, so it is the same timeline all day.
  const until = addDays(now, OVERVIEW_DAYS + 1).getTime();
  const times = new Set<number>([now.getTime()]);
  let clock = clockAt(now);
  const firstHour = clock.start + ((now.getHours() % 12 || 12) + 1) * HOUR;
  for (let time = firstHour; time < until; time += HOUR) {
    const next = clockAt(new Date(time));
    const carriesOn =
      next.start === clock.start && next.digits === clock.digits && next.period === clock.period;
    if (!carriesOn) times.add(time);
    clock = next;
  }
  for (const { due } of dues)
    if (due.getTime() > now.getTime() && due.getTime() < until) times.add(due.getTime());
  return [...times]
    .sort((left, right) => left - right)
    .map((time) => ({ date: new Date(time), props: propsAt(new Date(time)) }));
}

/** Both at once, for the Today widget. */
function overviewFor(at: Date, logs: DailyLog[], dues: Due[]): TodayOverviewProps {
  const day = startOfDay(at);
  const tasks = tasksFor(day, logs);
  return {
    signedIn: true,
    day: shortDayLabel(day),
    clock: clockAt(at),
    tasks: { total: tasks.total, done: tasks.done },
    // All of the day's, not only the ones the reminders widget lists.
    reminders: { count: dues.filter(({ due }) => toDateKey(due) === toDateKey(day)).length },
  };
}

/** Each later due time today, once: when "next" moves on. */
function dueTimesBetween(dues: Due[], from: Date, until: Date) {
  return dues
    .map(({ due }) => due)
    .filter((due) => due > from && due < until)
    .filter((due, index, all) => index === 0 || due.getTime() !== all[index - 1].getTime());
}

// --- The hook ---------------------------------------------------------------------

/** Mounted once while signed in (AppShell): sends today's tasks and reminders to the widgets. */
export function useWidgetSync() {
  // "Now" moves on whenever the app comes back to the front (a new day, say).
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(new Date());
      else flushWidgets();
    });
    return () => subscription.remove();
  }, []);

  // The familiar by herself: always the same, so once.
  useEffect(() => {
    void loadWidgets()
      .then((widgets) => {
        if (widgets) send(widgets, 'qurinoa', [{ date: new Date(), props: {} }]);
      })
      .catch((error) => console.warn('Could not update the familiar widget', error));
  }, []);

  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  // The last day the Today widget's timeline reaches.
  const lastDay = addDays(today, OVERVIEW_DAYS);

  // Today's month and the last day's (often the same): the same queries as
  // Home and the pages, so an edit there reaches the widgets.
  const months = [{ year: today.getFullYear(), month: today.getMonth() + 1 }];
  if (lastDay.getMonth() !== today.getMonth())
    months.push({ year: lastDay.getFullYear(), month: lastDay.getMonth() + 1 });
  const logQueries = useDailyLogMonths(months);
  const thisMonth = useReminderList({ year: today.getFullYear(), month: today.getMonth() + 1 });
  const nextMonth = useReminderList({
    year: lastDay.getFullYear(),
    month: lastDay.getMonth() + 1,
  });

  // The logs as loaded; `logsKey` changes when any month reloads.
  const logsReady = logQueries.every((query) => query.isSuccess);
  const logs = logsReady ? logQueries.flatMap((query) => query.data ?? []) : null;
  const logsKey = logsReady ? logQueries.map((query) => query.dataUpdatedAt).join(',') : '';
  const dues = useMemo<Due[] | null>(() => {
    if (!thisMonth.isSuccess || !nextMonth.isSuccess) return null;
    const byId = new Map<string, Reminder>();
    for (const reminder of [...thisMonth.data, ...nextMonth.data]) byId.set(reminder.id, reminder);
    return [...byId.values()]
      .map((reminder) => ({ reminder, due: parseReminderTime(reminder.dueTime) }))
      .filter((item): item is Due => item.due != null)
      .sort((left, right) => left.due.getTime() - right.due.getTime());
  }, [thisMonth.isSuccess, thisMonth.data, nextMonth.isSuccess, nextMonth.data]);

  useEffect(() => {
    if (!logs) return;
    let cancelled = false;
    void (async () => {
      const widgets = await loadWidgets();
      if (!widgets || cancelled) return;
      send(widgets, 'tasks', [
        { date: now, props: tasksFor(today, logs) },
        { date: tomorrow, props: tasksFor(tomorrow, logs) },
      ]);
    })().catch((error) => console.warn('Could not update the tasks widget', error));
    return () => {
      cancelled = true;
    };
    // `today`/`tomorrow` follow `now`; `logs` follows `logsKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logsKey, now]);

  useEffect(() => {
    if (!dues) return;
    let cancelled = false;
    void (async () => {
      const widgets = await loadWidgets();
      if (!widgets || cancelled) return;
      // Now, then each later due time today (the next one moves on), then midnight.
      const changes = dueTimesBetween(dues, now, tomorrow);
      send(widgets, 'reminders', [
        { date: now, props: remindersFor(today, now, dues) },
        ...changes.map((due) => ({ date: due, props: remindersFor(today, due, dues) })),
        { date: tomorrow, props: remindersFor(tomorrow, tomorrow, dues) },
      ]);
    })().catch((error) => console.warn('Could not update the reminders widget', error));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dues, now]);

  useEffect(() => {
    if (!logs || !dues) return;
    let cancelled = false;
    void (async () => {
      const widgets = await loadWidgets();
      if (!widgets || cancelled) return;
      send(
        widgets,
        'overview',
        overviewTimeline(now, dues, (at) => overviewFor(at, logs, dues))
      );
    })().catch((error) => console.warn('Could not update the Today widget', error));
    return () => {
      cancelled = true;
    };
    // `logs` follows `logsKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logsKey, dues, now]);
}
