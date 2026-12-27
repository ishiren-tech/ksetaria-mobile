// Shapes returned by ksetaria-api (src/mappers/userMappers.ts and
// src/services/dailyLogService.ts mapDailyLog).

export const Subscription = { Free: 1, Pro: 2, Enterprise: 3 } as const;
export type SubscriptionValue = (typeof Subscription)[keyof typeof Subscription];

export const SubscriptionLabel: Record<number, string> = {
  [Subscription.Free]: 'Free',
  [Subscription.Pro]: 'Pro',
  [Subscription.Enterprise]: 'Enterprise',
};

export type User = {
  userId: string;
  userName: string;
  email: string;
  status: number;
  subscription: SubscriptionValue;
  createdOn: string;
  updatedOn: string;
  lastSignInOn: string;
};

export type Profile = {
  profileId: string;
  userId: string;
  fullname: string;
  nickname: string;
  email: string;
  rank: number;
  experience: number;
  /** Ksetral Coins; the stored field keeps its pre-rename name. */
  quextralCoins: number;
  profileIcon: string;
  profilePicture: string;
  avatar: unknown | null;
  /** The editable details (ksetaria-api profile mapper); DD-MM-YYYY, 0 = unspecified. */
  dateOfBirth?: string;
  gender?: number;
  contactNumber?: string;
  address?: string;
  city?: string;
  country?: string;
  postalCode?: string;
  createdOn: string;
  updatedOn: string;
};

export type AuthSession = { user: User; profile: Profile | null };

export const DAILY_LOG_CATEGORIES = ['work_tasks', 'school_tasks', 'personal_tasks'] as const;
export type DailyLogCategory = (typeof DAILY_LOG_CATEGORIES)[number];

export const TaskStatus = { NotStarted: 1, InProgress: 2, Done: 3, Blocked: 4 } as const;
export type TaskStatusValue = (typeof TaskStatus)[keyof typeof TaskStatus];

export const Priority = { Low: 1, Medium: 2, High: 3, Critical: 4 } as const;
export type PriorityValue = (typeof Priority)[keyof typeof Priority];

export type DailyLog = {
  id: string;
  userId: string;
  category: DailyLogCategory;
  /** YYYY-MM-DD */
  date: string;
  task: string;
  /** 0 when unset. */
  priority: number;
  /** DD-MM-YYYY HH:mm, or '' */
  deadline: string;
  status: TaskStatusValue;
  remarks: string;
  reference: string;
  /** Its place among its date's logs, once they have been dragged into an order. */
  order?: number | null;
  createdOn: string;
};

export type DailyLogPayload = {
  category: DailyLogCategory;
  date: string;
  task: string;
  priority: number;
  deadline: string;
  status: TaskStatusValue;
  remarks: string;
  reference: string;
};

// --- Reminders (ksetaria-web/src/utils/common.js) ---------------------------

export const ReminderStatus = { Upcoming: 1, Snooze: 2, Sent: 3 } as const;
export type ReminderStatusValue = (typeof ReminderStatus)[keyof typeof ReminderStatus];

export const ReminderChannel = {
  InApp: 1,
  WhatsApp: 2,
  Email: 3,
  Telegram: 4,
  Browser: 5,
} as const;

/** Numbered as stored: Weekly came last, so it is 6. */
export const ReminderRepeat = {
  Never: 1,
  Hourly: 2,
  Daily: 3,
  Monthly: 4,
  Yearly: 5,
  Weekly: 6,
} as const;

export const ReminderCategory = {
  Work: 1,
  Personal: 2,
  Health: 3,
  Finance: 4,
  School: 5,
  Shopping: 6,
  Family: 7,
  Home: 8,
  Travel: 9,
  Events: 10,
  Appointments: 11,
  Bills: 12,
  Fitness: 13,
  Hobbies: 14,
  Pets: 15,
  Maintenance: 16,
  Goals: 17,
  Other: 18,
  Birthday: 19,
  DateHangout: 20,
} as const;

export type Reminder = {
  id: string;
  userId: string;
  reminder: string;
  category: number;
  /** DD-MM-YYYY HH:mm */
  dueTime: string;
  /** DD-MM-YYYY HH:mm */
  remindAt: string;
  notes: string;
  channel: number;
  repeat: number;
  status: number;
  createdOn: string;
};

export type ReminderPayload = {
  reminder: string;
  category: number;
  dueTime: string;
  remindAt: string;
  notes: string;
  channel: number;
  repeat: number;
  status: number;
};

// --- Holidays and notes -----------------------------------------------------

/** A holiday of the user's own, one day or a span (YYYY-MM-DD). */
export type CustomHoliday = {
  id: string;
  name: string;
  dateFrom: string;
  dateTo: string;
  notes: string;
};

export type Note = {
  id: string;
  title: string;
  /** Markdown, as the web's editor stores it. */
  body: string;
  accent: string;
  isDraft?: boolean;
  createdOn: string;
  updatedOn: string;
};
