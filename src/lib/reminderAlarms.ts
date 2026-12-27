import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ReminderAlarms, type ReminderAlarmRecord } from '../../modules/ksetaria-alarms';
import { useSignedInUser } from '@/auth/AuthProvider';
import { getReminders, updateReminder } from '@/lib/api';
import { queryKeys } from '@/lib/queries';
import { formatDateTimeDMY, parseReminderTime } from '@/lib/reminders';
import { ReminderChannel, ReminderStatus, type Reminder, type ReminderPayload } from '@/lib/types';

/*
 * In-App reminders as alarms. Each upcoming one is scheduled as a system alarm
 * (modules/ksetaria-alarms, AlarmKit), so it rings at its time even with the
 * app closed, with Close and Snooze on the lock screen (that Snooze sets a new
 * alarm itself; its reminder's Remind at is moved to match here). While the app is open
 * a ringing alarm, or a due reminder that has no alarm, also brings up the
 * alarm screen with the familiar (components/reminders/ReminderAlarm).
 *
 * Close and Snooze do what the web's in-app reminder popup does: Close marks
 * the reminder Sent; Snooze moves its Remind at on by 10 minutes. An alarm closed
 * on the lock screen is noticed here (its alarm is gone after its time) and the
 * reminder is marked Sent then.
 *
 * Before iOS 26 there are no system alarms: the reminder comes as an ordinary
 * notification, and Close and Snooze are on the alarm screen once it is opened.
 */

export const REMINDER_ALARM_SNOOZE_MINUTES = 10;
export const REMINDER_ALARM_CLOSE_LABEL = 'Close';
export const REMINDER_ALARM_SNOOZE_LABEL = 'Snooze';

/** A due reminder still shows for a day, as on the web. */
const CATCH_UP_MS = 24 * 60 * 60 * 1000;
/** How often the reminders are re-read, for ones made on another device. */
const REFETCH_MS = 5 * 60_000;
/** How often the clock is checked for a reminder coming due. */
const TICK_MS = 30_000;
/** The soonest this many get alarms; the system has a limit. */
const MAX_ALARMS = 40;

export type ActiveReminderAlarm = {
  reminder: Reminder | null;
  title: string;
  remindAt: string;
  /** The system alarm ringing for it, if any. */
  alarmId: string | null;
};

const alarmKey = (reminderId: string, remindAt: string) => `${reminderId}|${remindAt}`;

function fireTime(reminder: Reminder): number | null {
  return parseReminderTime(reminder.remindAt)?.getTime() ?? null;
}

/** Last month, this month and next: what a due or upcoming alarm can belong to. */
function monthsAround(now: Date) {
  return [-1, 0, 1].map((offset) => {
    const date = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    return { year: date.getFullYear(), month: date.getMonth() + 1 };
  });
}

function payloadOf(reminder: Reminder, patch: Partial<ReminderPayload>): ReminderPayload {
  return {
    reminder: reminder.reminder,
    category: reminder.category,
    dueTime: reminder.dueTime,
    remindAt: reminder.remindAt,
    notes: reminder.notes,
    channel: reminder.channel,
    repeat: reminder.repeat,
    status: reminder.status,
    ...patch,
  };
}

/** The months' In-App reminders, once; the same list until their data changes. */
function combineInAppReminders(results: { isSuccess: boolean; data?: Reminder[] }[]) {
  const byId = new Map<string, Reminder>();
  for (const result of results) {
    for (const reminder of result.data ?? []) {
      if (reminder.channel === ReminderChannel.InApp) byId.set(reminder.id, reminder);
    }
  }
  return { loaded: results.every((result) => result.isSuccess), reminders: [...byId.values()] };
}

const sameRecords = (a: ReminderAlarmRecord[], b: ReminderAlarmRecord[]) =>
  JSON.stringify([...a].sort((x, y) => x.id.localeCompare(y.id))) ===
  JSON.stringify([...b].sort((x, y) => x.id.localeCompare(y.id)));

/** Signed out: nothing of the last person's rings on this phone any more. */
export function clearAlarms() {
  // `stop` takes away a waiting alarm as well as a ringing one.
  for (const alarm of ReminderAlarms.list()) ReminderAlarms.stop(alarm.id);
  ReminderAlarms.clearFocus();
}

/** What the reminder form says where In-App reminders can't ring as alarms; null where they can. */
export function reminderDeliveryNote() {
  if (ReminderAlarms.delivery() !== 'notification') return null;
  if (ReminderAlarms.authorizationState() === 'denied') {
    return 'Notifications are off for Ksetaria, so In-App reminders only show while the app is open. Turn them on in the Settings app.';
  }
  return 'On this version of iOS, In-App reminders arrive as notifications. Ringing alarms need iOS 26 or later.';
}

export function useReminderAlarms() {
  const { user } = useSignedInUser();
  const queryClient = useQueryClient();
  const supported = ReminderAlarms.delivery() !== 'none';

  const [now, setNow] = useState(() => Date.now());
  const monthKey = new Date(now).toISOString().slice(0, 7);
  // Only a new month changes which months are loaded.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const months = useMemo(() => monthsAround(new Date(now)), [monthKey]);

  const { loaded, reminders } = useQueries({
    queries: months.map(({ year, month }) => ({
      queryKey: queryKeys.remindersMonth(user.userId, year, month),
      queryFn: () => getReminders(user.userId, { year, month }),
      refetchInterval: REFETCH_MS,
    })),
    combine: combineInAppReminders,
  });

  // The alarms the system holds for reminders, kept current.
  const [alarms, setAlarms] = useState<ReminderAlarmRecord[]>(() => ReminderAlarms.list());
  const refreshAlarms = useCallback(() => {
    const next = ReminderAlarms.list();
    setAlarms((current) => (sameRecords(current, next) ? current : next));
  }, []);
  useEffect(() => {
    const subscription = ReminderAlarms.addChangeListener(() => refreshAlarms());
    const appState = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      refreshAlarms();
      setNow(Date.now());
    });
    const tick = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => {
      subscription?.remove();
      appState.remove();
      clearInterval(tick);
    };
  }, [refreshAlarms]);

  // Reminders closed or snoozed here, kept out of the alarm screen until the
  // reminders are read again.
  const [handled, setHandled] = useState<ReadonlySet<string>>(() => new Set());

  /** Updates a reminder at once in every loaded month, then saves it. */
  const saveReminder = useCallback(
    async (reminder: Reminder, patch: Partial<ReminderPayload>) => {
      const next = { ...reminder, ...patch };
      queryClient.setQueriesData<Reminder[]>(
        { queryKey: queryKeys.remindersAll(user.userId) },
        (rows) => rows?.map((row) => (row.id === reminder.id ? next : row))
      );
      try {
        await updateReminder(user.userId, reminder.id, payloadOf(reminder, patch));
      } finally {
        void queryClient.invalidateQueries({ queryKey: queryKeys.remindersAll(user.userId) });
      }
    },
    [queryClient, user.userId]
  );

  // Keep the system's alarms in step with the reminders.
  const syncing = useRef(false);
  // Off once signed out, so a sync still under way sets no more alarms.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const failed = useRef(new Set<string>());
  useEffect(() => {
    if (!supported || !loaded || syncing.current) return;
    syncing.current = true;
    void (async () => {
      try {
        const live = new Set<string>();
        for (const record of alarms) {
          const reminder = reminders.find((item) => item.id === record.reminderId);
          if (record.state === 'gone' && record.notification) {
            // It has been shown, not closed: the alarm screen takes over.
            ReminderAlarms.stop(record.id);
            continue;
          }
          if (record.state === 'gone') {
            ReminderAlarms.forget(record.id);
            // Gone after its time: closed on the lock screen.
            if (
              record.fireDate <= now &&
              reminder &&
              reminder.remindAt === record.remindAt &&
              reminder.status !== ReminderStatus.Sent
            ) {
              await saveReminder(reminder, { status: ReminderStatus.Sent }).catch(() => {});
            }
            continue;
          }
          // Snoozed on the lock screen: the reminder's Remind at follows the alarm.
          if (record.snoozed && reminder && reminder.remindAt === record.remindAt) {
            const remindAt = formatDateTimeDMY(new Date(record.fireDate));
            ReminderAlarms.retag(record.id, remindAt);
            live.add(alarmKey(record.reminderId, remindAt));
            await saveReminder(reminder, { remindAt, status: ReminderStatus.Upcoming }).catch(
              () => {}
            );
            continue;
          }
          if (record.state === 'scheduled') {
            const fire = reminder ? fireTime(reminder) : null;
            const wanted =
              reminder &&
              reminder.status !== ReminderStatus.Sent &&
              reminder.remindAt === record.remindAt &&
              reminder.reminder === record.title &&
              // Made before Snooze followed Remind at: set again with the new Snooze.
              record.snoozeMinutes !== undefined &&
              fire !== null &&
              fire > now;
            if (!wanted) {
              ReminderAlarms.cancel(record.id);
              continue;
            }
          }
          live.add(alarmKey(record.reminderId, record.remindAt));
        }

        // iOS asks once, and only while the app is on screen; a "no" stays until Settings.
        if (ReminderAlarms.authorizationState() === 'notDetermined') {
          if (AppState.currentState !== 'active') return;
          await ReminderAlarms.requestAuthorization().catch(() => 'denied');
        }
        if (ReminderAlarms.authorizationState() !== 'authorized') return;
        const upcoming = reminders
          .filter((reminder) => reminder.status !== ReminderStatus.Sent)
          .map((reminder) => ({ reminder, fire: fireTime(reminder) }))
          .filter((item): item is { reminder: Reminder; fire: number } => {
            return item.fire !== null && item.fire > now;
          })
          .sort((a, b) => a.fire - b.fire)
          .slice(0, MAX_ALARMS);
        for (const { reminder, fire } of upcoming) {
          const key = alarmKey(reminder.id, reminder.remindAt);
          if (live.has(key) || failed.current.has(key)) continue;
          if (!mounted.current) return;
          try {
            const id = await ReminderAlarms.schedule({
              reminderId: reminder.id,
              remindAt: reminder.remindAt,
              title: reminder.reminder,
              fireDate: fire,
              snoozeMinutes: REMINDER_ALARM_SNOOZE_MINUTES,
              closeLabel: REMINDER_ALARM_CLOSE_LABEL,
              snoozeLabel: REMINDER_ALARM_SNOOZE_LABEL,
            });
            if (!mounted.current) ReminderAlarms.stop(id);
          } catch {
            // Not allowed, or the system's limit: left to the alarm screen.
            failed.current.add(key);
          }
        }
      } finally {
        syncing.current = false;
        refreshAlarms();
      }
    })();
  }, [supported, loaded, reminders, alarms, now, saveReminder, refreshAlarms]);

  // What the alarm screen shows: a ringing alarm first, then a due reminder
  // with no alarm (alarms not allowed, or it came due before it got one).
  const active = useMemo<ActiveReminderAlarm | null>(() => {
    const ringing = alarms.find((record) => record.state === 'alerting');
    if (ringing) {
      return {
        reminder: reminders.find((item) => item.id === ringing.reminderId) ?? null,
        title: ringing.title,
        remindAt: ringing.remindAt,
        alarmId: ringing.id,
      };
    }
    const withAlarm = new Set(alarms.map((record) => record.reminderId));
    const due = reminders
      .filter((reminder) => reminder.status !== ReminderStatus.Sent)
      .filter((reminder) => !withAlarm.has(reminder.id))
      .filter((reminder) => !handled.has(alarmKey(reminder.id, reminder.remindAt)))
      .map((reminder) => ({ reminder, fire: fireTime(reminder) }))
      .filter((item) => item.fire !== null && item.fire <= now && now - item.fire < CATCH_UP_MS)
      .sort((a, b) => (a.fire ?? 0) - (b.fire ?? 0))[0];
    if (!due) return null;
    return {
      reminder: due.reminder,
      title: due.reminder.reminder,
      remindAt: due.reminder.remindAt,
      alarmId: null,
    };
  }, [alarms, reminders, handled, now]);

  const settle = useCallback(
    (alarm: ActiveReminderAlarm) => {
      if (alarm.alarmId) ReminderAlarms.stop(alarm.alarmId);
      if (alarm.reminder) {
        const key = alarmKey(alarm.reminder.id, alarm.remindAt);
        setHandled((current) => new Set(current).add(key));
      }
      refreshAlarms();
    },
    [refreshAlarms]
  );

  /** Close: the reminder is done (Sent). */
  const close = useCallback(() => {
    if (!active) return;
    settle(active);
    if (active.reminder) {
      void saveReminder(active.reminder, { status: ReminderStatus.Sent }).catch(() => {});
    }
  }, [active, settle, saveReminder]);

  /**
   * Snooze: its Remind at moves on by 10 minutes (from its own time, not from
   * now), and by 10 more while that is still past, so it never rings at once.
   */
  const snooze = useCallback(() => {
    if (!active) return;
    settle(active);
    if (active.reminder) {
      const step = REMINDER_ALARM_SNOOZE_MINUTES * 60_000;
      const from = parseReminderTime(active.remindAt)?.getTime() ?? Date.now();
      let next = from + step;
      while (next <= Date.now()) next += step;
      const remindAt = formatDateTimeDMY(new Date(next));
      void saveReminder(active.reminder, { remindAt, status: ReminderStatus.Upcoming }).catch(
        () => {}
      );
    }
  }, [active, settle, saveReminder]);

  return { active, close, snooze };
}
