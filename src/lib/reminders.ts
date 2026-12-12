// Ported from ksetaria-web/src/utils/common.js, utils/reminders/*
// (reminderTableFormat, reminderFormUtils, reminderUtils, reminderSearch) and
// data/reminderValidation.js, so the app labels, orders, derives status for
// and validates reminders exactly as the web does.

import type { ComponentProps } from 'react';

import type { Icon } from '@/components/ui';
import {
  ReminderCategory,
  ReminderChannel,
  ReminderRepeat,
  ReminderStatus,
  type Reminder,
  type ReminderPayload,
  type ReminderStatusValue,
} from '@/lib/types';

type IconNames = Pick<ComponentProps<typeof Icon>, 'ios' | 'android'>;

// --- Labels and options -----------------------------------------------------

export const ReminderStatusLabel: Record<ReminderStatusValue, string> = {
  [ReminderStatus.Upcoming]: 'Upcoming',
  [ReminderStatus.Snooze]: 'Snooze',
  [ReminderStatus.Sent]: 'Sent',
};

export const ReminderChannelLabel: Record<number, string> = {
  [ReminderChannel.InApp]: 'In-App',
  [ReminderChannel.WhatsApp]: 'WhatsApp',
  [ReminderChannel.Email]: 'Email',
  [ReminderChannel.Telegram]: 'Telegram',
  [ReminderChannel.Browser]: 'Browser',
};

/** What the web offers to pick (Email is hidden there). */
export const REMINDER_CHANNEL_OPTIONS = [
  ReminderChannel.InApp,
  ReminderChannel.Browser,
  ReminderChannel.Telegram,
].map((value) => ({ value, label: ReminderChannelLabel[value] }));

export const ReminderRepeatLabel: Record<number, string> = {
  [ReminderRepeat.Never]: 'Never',
  [ReminderRepeat.Hourly]: 'Hourly',
  [ReminderRepeat.Daily]: 'Daily',
  [ReminderRepeat.Weekly]: 'Weekly',
  [ReminderRepeat.Monthly]: 'Monthly',
  [ReminderRepeat.Yearly]: 'Yearly',
};

export const REMINDER_REPEAT_OPTIONS = [
  ReminderRepeat.Never,
  ReminderRepeat.Hourly,
  ReminderRepeat.Daily,
  ReminderRepeat.Weekly,
  ReminderRepeat.Monthly,
  ReminderRepeat.Yearly,
].map((value) => ({ value, label: ReminderRepeatLabel[value] }));

export const ReminderCategoryLabel: Record<number, string> = {
  [ReminderCategory.Work]: 'Work',
  [ReminderCategory.Personal]: 'Personal',
  [ReminderCategory.Health]: 'Health',
  [ReminderCategory.Finance]: 'Finance',
  [ReminderCategory.School]: 'School',
  [ReminderCategory.Shopping]: 'Shopping',
  [ReminderCategory.Family]: 'Family',
  [ReminderCategory.Home]: 'Home',
  [ReminderCategory.Travel]: 'Travel',
  [ReminderCategory.Events]: 'Events',
  [ReminderCategory.Appointments]: 'Appointments',
  [ReminderCategory.Bills]: 'Bills',
  [ReminderCategory.Fitness]: 'Fitness',
  [ReminderCategory.Hobbies]: 'Hobbies',
  [ReminderCategory.Pets]: 'Pets',
  [ReminderCategory.Maintenance]: 'Maintenance',
  [ReminderCategory.Goals]: 'Goals',
  [ReminderCategory.Birthday]: 'Birthday',
  [ReminderCategory.DateHangout]: 'Date / Hangout',
  [ReminderCategory.Other]: 'Other',
};

/** The web's REMINDER_CATEGORY_ORDER. */
export const REMINDER_CATEGORY_OPTIONS = [
  ReminderCategory.Work,
  ReminderCategory.School,
  ReminderCategory.Personal,
  ReminderCategory.Health,
  ReminderCategory.Finance,
  ReminderCategory.Shopping,
  ReminderCategory.Family,
  ReminderCategory.Home,
  ReminderCategory.Travel,
  ReminderCategory.Events,
  ReminderCategory.Appointments,
  ReminderCategory.Bills,
  ReminderCategory.Fitness,
  ReminderCategory.Hobbies,
  ReminderCategory.Pets,
  ReminderCategory.Maintenance,
  ReminderCategory.Goals,
  ReminderCategory.Birthday,
  ReminderCategory.DateHangout,
  ReminderCategory.Other,
].map((value) => ({ value, label: ReminderCategoryLabel[value] }));

/** The web's lucide category icons, as SF Symbols and Material Symbols. */
export const REMINDER_CATEGORY_ICON: Record<number, IconNames> = {
  [ReminderCategory.Work]: { ios: 'briefcase', android: 'work' },
  [ReminderCategory.Personal]: { ios: 'person', android: 'person' },
  [ReminderCategory.Health]: { ios: 'waveform.path.ecg', android: 'monitor_heart' },
  [ReminderCategory.Finance]: { ios: 'doc.text', android: 'receipt' },
  [ReminderCategory.School]: { ios: 'graduationcap', android: 'school' },
  [ReminderCategory.Shopping]: { ios: 'bag', android: 'shopping_bag' },
  [ReminderCategory.Family]: { ios: 'person.2', android: 'group' },
  [ReminderCategory.Home]: { ios: 'house', android: 'home' },
  [ReminderCategory.Travel]: { ios: 'airplane', android: 'flight' },
  [ReminderCategory.Events]: { ios: 'calendar', android: 'calendar_month' },
  [ReminderCategory.Appointments]: { ios: 'calendar', android: 'calendar_month' },
  [ReminderCategory.Bills]: { ios: 'doc.text', android: 'receipt' },
  [ReminderCategory.Fitness]: { ios: 'dumbbell', android: 'fitness_center' },
  [ReminderCategory.Hobbies]: { ios: 'target', android: 'track_changes' },
  [ReminderCategory.Pets]: { ios: 'pawprint', android: 'pets' },
  [ReminderCategory.Maintenance]: { ios: 'wrench', android: 'build' },
  [ReminderCategory.Goals]: { ios: 'target', android: 'track_changes' },
  [ReminderCategory.Birthday]: { ios: 'birthday.cake', android: 'cake' },
  [ReminderCategory.DateHangout]: { ios: 'heart', android: 'favorite' },
  [ReminderCategory.Other]: { ios: 'briefcase', android: 'work' },
};

const WORK_TONE = new Set<number>([
  ReminderCategory.Work,
  ReminderCategory.Finance,
  ReminderCategory.School,
  ReminderCategory.Events,
  ReminderCategory.Appointments,
  ReminderCategory.Goals,
  ReminderCategory.Maintenance,
]);

/** Blue for work-like categories, green for the rest (themes/noir/reminders.css). */
export function reminderCategoryTone(category: number) {
  return WORK_TONE.has(Number(category))
    ? { color: '#60a5fa', background: 'rgba(37, 99, 235, 0.14)' }
    : { color: '#4ade80', background: 'rgba(22, 163, 74, 0.14)' };
}

// --- Dates ------------------------------------------------------------------

const pad = (value: number) => String(value).padStart(2, '0');

/** The API's DD-MM-YYYY HH:mm. */
export function formatDateTimeDMY(date: Date): string {
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function parseReminderTime(value: string): Date | null {
  const match = String(value ?? '')
    .trim()
    .match(/^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2})$/);
  if (!match) return null;
  const [, day, month, year, hour, minute] = match.map(Number);
  return new Date(year, month - 1, day, hour, minute);
}

/** "03-12-2026 9:30 PM" */
export function formatDateTimeDMY12h(value: string): string {
  const date = parseReminderTime(value);
  if (!date) return '';
  const hours = date.getHours();
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()} ${
    hours % 12 || 12
  }:${pad(date.getMinutes())} ${hours >= 12 ? 'PM' : 'AM'}`;
}

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export type DueDateTone = 'today' | 'yesterday' | 'muted';

/** "Today", "Yesterday", "Tomorrow", otherwise "Dec 3, 2026", with its tone. */
export function formatDueDateLine(value: string): { text: string; tone: DueDateTone } {
  const date = parseReminderTime(value);
  if (!date) return { text: '—', tone: 'muted' };
  const dayDiff = Math.round(
    (startOfDay(date).getTime() - startOfDay(new Date()).getTime()) / 86_400_000
  );
  if (dayDiff === 0) return { text: 'Today', tone: 'today' };
  if (dayDiff === -1) return { text: 'Yesterday', tone: 'yesterday' };
  if (dayDiff === 1) return { text: 'Tomorrow', tone: 'muted' };
  return {
    text: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
    tone: 'muted',
  };
}

/** 24-hour "21:30" */
export function formatDueClock(value: string): string {
  const date = parseReminderTime(value);
  return date ? `${pad(date.getHours())}:${pad(date.getMinutes())}` : '';
}

function formatDuration(totalMinutes: number): string {
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remainingHours = hours % 24;
    return remainingHours === 0 ? `${days}d` : `${days}d ${remainingHours}h`;
  }
  return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
}

/** "in 2h 10m" or "3d ago", and whether it is past. */
export function formatDueCountdown(value: string): { text: string; past: boolean } {
  const date = parseReminderTime(value);
  if (!date) return { text: '', past: false };
  const diffMs = date.getTime() - Date.now();
  const duration = formatDuration(Math.max(1, Math.round(Math.abs(diffMs) / 60_000)));
  return diffMs > 0
    ? { text: `in ${duration}`, past: false }
    : { text: `${duration} ago`, past: true };
}

// --- Status -----------------------------------------------------------------

const SNOOZE_WINDOW_MS = 24 * 3_600_000;

/**
 * Status as the web derives it: Sent once marked sent; otherwise Upcoming
 * before it is due, Snooze for a day after, then Sent.
 */
export function getReminderStatus(
  reminder: Pick<Reminder, 'status' | 'dueTime'>
): ReminderStatusValue {
  if (Number(reminder.status) === ReminderStatus.Sent) return ReminderStatus.Sent;
  const due = parseReminderTime(reminder.dueTime);
  if (!due) return ReminderStatus.Upcoming;
  const now = Date.now();
  if (due.getTime() > now) return ReminderStatus.Upcoming;
  return now - due.getTime() <= SNOOZE_WINDOW_MS ? ReminderStatus.Snooze : ReminderStatus.Sent;
}

/** Status colours (themes/noir/main-page.css --reminder-status-*). */
export const REMINDER_STATUS_COLOR: Record<ReminderStatusValue, string> = {
  [ReminderStatus.Upcoming]: '#60a5fa',
  [ReminderStatus.Snooze]: '#f87171',
  [ReminderStatus.Sent]: '#94a3b8',
};

/** By theme: Noir's above, Blanc's --reminder-status-*-color in light. */
export const REMINDER_STATUS_COLORS: Record<
  'dark' | 'light',
  Record<ReminderStatusValue, string>
> = {
  dark: REMINDER_STATUS_COLOR,
  light: {
    [ReminderStatus.Upcoming]: '#2563eb',
    [ReminderStatus.Snooze]: '#dc2626',
    [ReminderStatus.Sent]: '#475569',
  },
};

// --- List -------------------------------------------------------------------

export type ReminderSortKey = 'dueTime' | 'remindAt';

export function sortReminders(
  reminders: Reminder[],
  key: ReminderSortKey,
  direction: 'asc' | 'desc'
): Reminder[] {
  return [...reminders].sort((left, right) => {
    const comparison =
      (parseReminderTime(left[key])?.getTime() ?? 0) -
        (parseReminderTime(right[key])?.getTime() ?? 0) || left.id.localeCompare(right.id);
    return direction === 'asc' ? comparison : -comparison;
  });
}

/** The reminder and its remarks, as the web's reminderSearch searches them. */
export function reminderMatchesSearch(reminder: Reminder, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return `${reminder.reminder}\n${reminder.notes}`.toLowerCase().includes(needle);
}

// --- Form -------------------------------------------------------------------

/** Remind at is picked in ten-minute steps on the web. */
export const REMIND_AT_MINUTES = [0, 10, 20, 30, 40, 50];

export function snapRemindAtMinute(minute: number): number {
  return REMIND_AT_MINUTES.reduce((closest, candidate) =>
    Math.abs(candidate - minute) < Math.abs(closest - minute) ? candidate : closest
  );
}

export type ReminderFormValues = {
  reminder: string;
  category: number;
  dueTime: Date;
  remindAt: Date;
  notes: string;
  channel: number;
  repeat: number;
};

function withSnappedMinutes(date: Date): Date {
  const snapped = new Date(date);
  snapped.setMinutes(snapRemindAtMinute(snapped.getMinutes()), 0, 0);
  return snapped;
}

/** Due an hour from now, on the next ten minutes; remind half an hour before. */
export function createInitialReminderValues(
  category: number = ReminderCategory.Work
): ReminderFormValues {
  const due = new Date(Date.now() + 60 * 60 * 1000);
  const remainder = due.getMinutes() % 10;
  if (remainder !== 0) due.setMinutes(due.getMinutes() + (10 - remainder));
  due.setSeconds(0, 0);
  return {
    reminder: '',
    category,
    dueTime: due,
    remindAt: new Date(due.getTime() - 30 * 60 * 1000),
    notes: '',
    channel: ReminderChannel.InApp,
    repeat: ReminderRepeat.Never,
  };
}

export function reminderValuesFromReminder(reminder: Reminder): ReminderFormValues {
  const initial = createInitialReminderValues();
  const remindAt = parseReminderTime(reminder.remindAt);
  return {
    reminder: reminder.reminder ?? '',
    category: Number(reminder.category) || ReminderCategory.Work,
    dueTime: parseReminderTime(reminder.dueTime) ?? initial.dueTime,
    remindAt: remindAt ? withSnappedMinutes(remindAt) : initial.remindAt,
    notes: reminder.notes ?? '',
    channel: Number(reminder.channel) || ReminderChannel.InApp,
    repeat: Number(reminder.repeat) || ReminderRepeat.Never,
  };
}

/** The web card's checks and wording; the past-time checks apply when adding. */
export function validateReminderForm(values: ReminderFormValues, isNew: boolean): string | null {
  if (!values.reminder.trim()) return 'Enter a reminder title.';
  if (!isNew) return null;
  const now = new Date();
  now.setSeconds(0, 0);
  if (values.dueTime.getTime() < now.getTime()) return 'Due time cannot be in the past.';
  if (values.remindAt.getTime() < now.getTime()) return 'Remind at cannot be in the past.';
  return null;
}

/** A new reminder starts Upcoming; an edited one keeps the status it had. */
export function toReminderPayload(
  values: ReminderFormValues,
  status: number = ReminderStatus.Upcoming
): ReminderPayload {
  return {
    reminder: values.reminder.trim(),
    category: values.category,
    dueTime: formatDateTimeDMY(values.dueTime),
    remindAt: formatDateTimeDMY(withSnappedMinutes(values.remindAt)),
    notes: values.notes.trim(),
    channel: values.channel,
    repeat: values.repeat,
    status: Number(status) || ReminderStatus.Upcoming,
  };
}
