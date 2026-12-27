import { useSignedInUser } from '@/auth/AuthProvider';
import { Subscription } from '@/lib/types';

/*
 * How far back each plan opens daily logs and reminders, as the API's
 * pastRecordAccessMonths (db.ts): the API leaves older ones out, and the notes
 * made here say so where they would have been. A plan not listed opens them all.
 */
const HISTORY_MONTHS: Record<number, number | undefined> = {
  [Subscription.Free]: 6,
};

/** The first day the plan opens, at midnight; null when it opens every one. */
export function earliestRecordDate(subscription: number, now = new Date()): Date | null {
  const months = HISTORY_MONTHS[Number(subscription)];
  if (months === undefined) return null;
  // The same day of the month, or that month's last day if it is shorter.
  const month = now.getMonth() - months;
  const lastDay = new Date(now.getFullYear(), month + 1, 0).getDate();
  return new Date(now.getFullYear(), month, Math.min(now.getDate(), lastDay));
}

/**
 * "Tasks before 27 Jun 2026 open with Pro.", when `from` (a day, or the first
 * of a month) is before what the plan opens; otherwise null.
 */
export function historyNote(
  what: string,
  from: Date,
  subscription: number,
  now = new Date()
): string | null {
  const earliest = earliestRecordDate(subscription, now);
  if (!earliest || from >= earliest) return null;
  const month = earliest.toLocaleDateString('en-US', { month: 'short' });
  return `${what} before ${earliest.getDate()} ${month} ${earliest.getFullYear()} open with Pro.`;
}

export function useHistoryNote(what: string, from: Date) {
  return historyNote(what, from, useSignedInUser().user.subscription);
}
