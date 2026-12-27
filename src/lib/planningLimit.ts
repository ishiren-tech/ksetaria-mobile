import { useSignedInUser } from '@/auth/AuthProvider';
import { Subscription } from '@/lib/types';
import { firstFilterYear, lastFilterYear } from '@/lib/yearFilter';

/*
 * How far ahead each plan can plan, as the API's futurePlanningMonths (db.ts):
 * the API refuses a later date, and the date pickers stop at it so that it
 * isn't offered. A plan without a limit keeps to the years the app shows.
 */
const PLANNING_MONTHS: Record<number, number | undefined> = {
  [Subscription.Free]: 6,
  [Subscription.Pro]: 12,
};

/** The first and last moment a daily log, reminder or holiday can be planned for. */
export function planningDates(subscription: number, now = new Date()) {
  const minimumDate = new Date(firstFilterYear(now), 0, 1);
  const lastShown = endOfYearsShown(now);
  const months = PLANNING_MONTHS[Number(subscription)];
  if (months === undefined) return { minimumDate, maximumDate: lastShown };

  // The same day of the month, or that month's last day if it is shorter.
  const month = now.getMonth() + months;
  const lastDay = new Date(now.getFullYear(), month + 1, 0).getDate();
  const day = Math.min(now.getDate(), lastDay);
  return { minimumDate, maximumDate: new Date(now.getFullYear(), month, day, 23, 59, 59) };
}

/** The end of the last year the app's year lists offer. */
export function endOfYearsShown(now = new Date()) {
  return new Date(lastFilterYear(now), 11, 31, 23, 59, 59);
}

export function usePlanningDates() {
  return planningDates(useSignedInUser().user.subscription);
}
