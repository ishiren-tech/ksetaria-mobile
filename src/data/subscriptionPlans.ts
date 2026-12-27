/*
 * The Adventurer Pass copy, from ksetaria-web's data/subscriptionPlans.js and
 * data/billing.js. The feature rows mirror the API's limit tables
 * (ksetaria-api/src/db.ts): they are copy, not enforcement, so when a limit
 * changes there it has to change here and on the web too.
 *
 * Braces mark the part of a phrase worth picking out, the number or word that
 * differs between the plans.
 */

export type PlanId = 'free' | 'pro';

export type SubscriptionPlan = {
  id: PlanId;
  label: string;
  tagline: string;
  featured?: boolean;
};

export const SUBSCRIPTION_PLANS: readonly SubscriptionPlan[] = [
  { id: 'free', label: 'Free', tagline: 'Start Your Journey' },
  { id: 'pro', label: 'Pro', tagline: 'Go Further', featured: true },
];

export type FeatureIcon =
  | 'log'
  | 'bell'
  | 'note'
  | 'calendar'
  | 'sparkle'
  | 'chart'
  | 'history'
  | 'calendarDays'
  | 'insight'
  | 'routine'
  | 'gem';

export type SubscriptionFeature = {
  id: string;
  icon: FeatureIcon;
  /** null: the plan doesn't include it, and the row is left out of that card. */
  free: string | null;
  pro: string | null;
};

export const SUBSCRIPTION_FEATURES: readonly SubscriptionFeature[] = [
  {
    id: 'work-logs',
    icon: 'log',
    free: '{5} Daily Work Logs per day',
    pro: '{20} Daily Work Logs per day',
  },
  {
    id: 'personal-logs',
    icon: 'log',
    free: '{5} Daily Personal Logs per day',
    pro: '{20} Daily Personal Logs per day',
  },
  {
    id: 'school-logs',
    icon: 'log',
    free: '{5} Daily School Logs per day',
    pro: '{20} Daily School Logs per day',
  },
  {
    id: 'reminders',
    icon: 'bell',
    free: '{3} Active Reminders in each category',
    pro: '{Unlimited} Active Reminders',
  },
  { id: 'notes', icon: 'note', free: '{10} Notes', pro: '{Unlimited} Notes' },
  {
    id: 'calendar',
    icon: 'calendar',
    free: 'Calendar, Custom Holidays & Planning',
    pro: 'Calendar, Custom Holidays & Planning',
  },
  {
    id: 'xp',
    icon: 'chart',
    free: '{x1} XP per completed task',
    pro: '{x1} XP per completed task',
  },
  {
    id: 'past-records',
    icon: 'history',
    free: 'Past {6 months} of records',
    pro: '{Full} record history',
  },
  {
    id: 'future-planning',
    icon: 'calendarDays',
    free: 'Plan up to {6 months} ahead',
    pro: 'Plan up to {1 year} ahead',
  },
  { id: 'routines', icon: 'routine', free: null, pro: 'Routines with Auto Reminders & Tasks' },
  { id: 'familiar', icon: 'sparkle', free: null, pro: 'Familiar AI Assistance' },
  { id: 'summaries', icon: 'insight', free: null, pro: 'Advanced Summaries & Insights' },
  // Not built yet on either side; shown as forward-looking, as the web does.
  { id: 'benefits', icon: 'gem', free: null, pro: 'Premium Ksetral Benefits' },
];

/** What both plans share reads first, so a plan's extras land together at the end. */
export function planRows(planId: PlanId) {
  const rows = SUBSCRIPTION_FEATURES.filter((row) => row[planId]);
  return [
    ...rows.filter((row) => row.free && row.pro),
    ...rows.filter((row) => !(row.free && row.pro)),
  ];
}

/** Splits a phrase on its braces: odd parts are the highlighted ones. */
export function phraseParts(phrase: string) {
  return phrase.split(/\{([^}]*)\}/g);
}

export const SUBSCRIPTION_TITLE = 'Adventurer Pass';
export const SUBSCRIPTION_SUBTITLE = 'Choose the pass that fits your journey.';
export const SUBSCRIPTION_CURRENT_BADGE = 'Current';
export const SUBSCRIPTION_CURRENT_CTA = 'Current Plan';
export const SUBSCRIPTION_SUBSCRIBE_CTA = 'Subscribe';
export const SUBSCRIPTION_UNSUBSCRIBE_CTA = 'Unsubscribe';
export const SUBSCRIPTION_CLOSE_LABEL = 'Close Adventurer Pass';

export const BILLING_PORTAL_CTA = 'Manage billing';
export const BILLING_PORTAL_FAILED_MESSAGE = 'Could not open billing settings. Please try again.';
export const BILLING_START_FAILED_MESSAGE = 'Could not open checkout. Please try again.';
export const BILLING_RESUME_CTA = 'Keep my subscription';
export const BILLING_CANCEL_CONFIRM_TITLE = 'Cancel your Pro pass?';
export const BILLING_CANCEL_CONFIRM_MESSAGE =
  'You will keep Pro until the end of the period you have already paid for, then return to Free. Nothing is deleted.';
export const BILLING_CANCEL_CONFIRM_LABEL = 'Cancel subscription';
export const BILLING_KEEP_LABEL = 'Keep it';
export const BILLING_RESUMED_MESSAGE = 'Your subscription will continue.';
export const BILLING_CANCEL_FAILED_MESSAGE = 'Could not cancel right now. Please try again.';
export const BILLING_RESUME_FAILED_MESSAGE = 'Could not resume right now. Please try again.';

export function billingEndsOnLabel(isoDate: string) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return 'Ends at the end of the period';
  return `Ends ${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

// --- The outcome card: one design for upgrading and cancelling ---------------------

export const PRO_CELEBRATION_TITLE = 'Pro Adventurer Pass';
export const PRO_CELEBRATION_SUBTITLE = 'Your pass is now upgraded to PRO.';
export const PRO_CELEBRATION_PERKS = [
  'Familiar AI Assistance unlocked',
  'Up to 20 daily logs a day in each category',
  'Unlimited reminders and notes',
] as const;
export const PRO_CELEBRATION_CTA = 'Continue your adventure';

export const PRO_CANCELLED_TITLE = 'Pro Adventurer Pass';
export const PRO_CANCELLED_NOTES = [
  'Pro features and limits stay available until your Pro Pass ends',
  'You can resume any time before then',
] as const;
export const PRO_CANCELLED_CTA = 'Got it';

export function proCancelledSubtitle(isoDate: string | null) {
  const date = new Date(isoDate ?? '');
  if (!isoDate || Number.isNaN(date.getTime())) {
    return 'Your pass will end when the current period does.\nHope to see you again!';
  }
  const formatted = date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return `Your pass will end on ${formatted}.\nHope to see you again!`;
}
