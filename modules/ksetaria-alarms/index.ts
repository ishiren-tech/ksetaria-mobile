import { requireOptionalNativeModule, type EventSubscription } from 'expo';

/*
 * Reminders as system alarms (iOS 26+ AlarmKit), from ios/KsetariaAlarmsModule.swift.
 * Elsewhere (Android, web, older iOS) the module is missing and isSupported is false.
 */

export type AlarmState = 'scheduled' | 'countdown' | 'paused' | 'alerting' | 'gone';
export type AlarmAuthorization = 'authorized' | 'denied' | 'notDetermined' | 'unsupported';

/** One reminder's alarm: which reminder (and which time of it) and where the alarm stands. */
export type ReminderAlarmRecord = {
  id: string;
  reminderId: string;
  /** The reminder's remindAt (DD-MM-YYYY HH:mm) the alarm was set for. */
  remindAt: string;
  title: string;
  /** Milliseconds since 1970. */
  fireDate: number;
  /** "gone": no longer with the system (closed, or taken away). */
  state: AlarmState;
  /**
   * Snoozed on the lock screen: it now rings at fireDate, and the reminder's
   * Remind at is still to be moved there (then `retag`).
   */
  snoozed?: boolean;
  /** Set on alarms made since Snooze follows Remind at; older ones lack it. */
  snoozeMinutes?: number;
};

export type ScheduleAlarmOptions = {
  reminderId: string;
  remindAt: string;
  title: string;
  fireDate: number;
  snoozeMinutes: number;
  closeLabel: string;
  snoozeLabel: string;
};

type NativeModule = {
  isSupported(): boolean;
  authorizationState(): AlarmAuthorization;
  requestAuthorization(): Promise<AlarmAuthorization>;
  schedule(options: ScheduleAlarmOptions): Promise<string>;
  scheduleFocus(options: { title: string; fireDate: number }): Promise<string>;
  clearFocus?(): void;
  cancel(id: string): void;
  stop(id: string): void;
  forget(id: string): void;
  retag(id: string, remindAt: string): void;
  list(): ReminderAlarmRecord[];
  addListener(
    event: 'onAlarmsChange',
    listener: (event: { alarms: ReminderAlarmRecord[] }) => void
  ): EventSubscription;
};

const native = requireOptionalNativeModule<NativeModule>('KsetariaAlarms');

export const ReminderAlarms = {
  isSupported: () => Boolean(native?.isSupported()),
  authorizationState: (): AlarmAuthorization => native?.authorizationState() ?? 'unsupported',
  requestAuthorization: async (): Promise<AlarmAuthorization> =>
    native ? native.requestAuthorization() : 'unsupported',
  schedule: (options: ScheduleAlarmOptions) => {
    if (!native) throw new Error('Alarms are not available on this device');
    return native.schedule(options);
  },
  /** A Focus circle's end: rings like a reminder, no Snooze, never in `list`. */
  scheduleFocus: async (title: string, fireDate: number) => {
    // A build from before Focus alarms has the module without this.
    if (!native?.scheduleFocus) throw new Error('Alarms are not available on this device');
    return native.scheduleFocus({ title, fireDate });
  },
  /** Takes away every Focus alarm a closed app left set. */
  clearFocus: () => native?.clearFocus?.(),
  cancel: (id: string) => native?.cancel(id),
  stop: (id: string) => native?.stop(id),
  forget: (id: string) => native?.forget(id),
  retag: (id: string, remindAt: string) => native?.retag(id, remindAt),
  list: (): ReminderAlarmRecord[] => native?.list() ?? [],
  addChangeListener: (listener: (alarms: ReminderAlarmRecord[]) => void) =>
    native?.addListener('onAlarmsChange', (event) => listener(event.alarms)) ?? null,
};
