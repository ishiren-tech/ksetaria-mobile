import { FirebaseError } from 'firebase/app';
import { getIdToken } from 'firebase/auth';

import { API_BASE_URL } from '@/config/env';
import { auth } from '@/lib/firebase';
import type { DailyLogDrop } from '@/lib/dailyLogs';
import type { Routine, RoutinePayload } from '@/lib/routines';
import type {
  AuthSession,
  DailyLog,
  DailyLogCategory,
  DailyLogPayload,
  Profile,
  CustomHoliday,
  Note,
  Reminder,
  ReminderPayload,
} from '@/lib/types';

export const SERVER_CONNECTION_ERROR =
  'Could not reach the Ksetaria server. Check your connection and try again.';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly isNetworkError = false
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type RequestOptions = { method?: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown };

/** The signed-in user's token. Renewing an old one needs the network too. */
async function currentIdToken() {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await getIdToken(user);
  } catch (error) {
    if (error instanceof FirebaseError && error.code === 'auth/network-request-failed') {
      throw new ApiError(SERVER_CONNECTION_ERROR, 0, true);
    }
    throw error;
  }
}

/**
 * One request to the Ksetaria API, signed with the current Firebase ID token.
 * Mirrors ksetaria-web/src/utils/api/httpClient.js: the server's `message` is
 * what the user sees, and a 204 resolves to null.
 */
export async function apiRequest<T>(path: string, { method = 'GET', body }: RequestOptions = {}) {
  const token = await currentIdToken();

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(SERVER_CONNECTION_ERROR, 0, true);
  }

  if (!response.ok) {
    let message = response.status >= 500 ? SERVER_CONNECTION_ERROR : 'Request failed.';
    try {
      const data = await response.json();
      if (data?.message) message = String(data.message);
    } catch {
      // Not JSON; keep the default.
    }
    throw new ApiError(message, response.status);
  }

  if (response.status === 204) return null as T;
  return (await response.json()) as T;
}

// --- Auth -----------------------------------------------------------------

/** The email to sign in with. The API gives a username's away only for the right password. */
export function resolveLoginEmail(emailOrUsername: string, password: string) {
  return apiRequest<{ email: string }>('/api/auth/resolve-login', {
    method: 'POST',
    body: { emailOrUsername, password },
  });
}

/** Records the sign-in and returns the Ksetaria user and profile. 404: no Ksetaria account yet. */
export function createAuthSession() {
  return apiRequest<AuthSession>('/api/auth/session', { method: 'POST', body: {} });
}

/**
 * A first Google sign-in's last step: makes the Ksetaria account under the
 * chosen username and returns its session (as /api/auth/session does).
 */
export function completeGoogleSignup(userName: string) {
  return apiRequest<AuthSession>('/api/auth/google/complete-signup', {
    method: 'POST',
    body: { userName },
  });
}

/**
 * Deletes the account for good: its subscription, everything saved and the
 * sign-in. When it fails, asking again finishes what was left.
 */
export function deleteAccount(userId: string) {
  return apiRequest<null>(`/api/users/${userId}`, { method: 'DELETE' });
}

/** 409 when the username is taken. */
export function checkUsernameAvailability(username: string) {
  return apiRequest<{ available: true }>(
    `/api/auth/check-username?username=${encodeURIComponent(username)}`
  );
}

/** 409 when the email is registered, with a different message for a Google account. */
export function checkEmailAvailability(email: string) {
  return apiRequest<{ available: true }>(
    `/api/auth/check-email?email=${encodeURIComponent(email)}`
  );
}

/**
 * Emails the link that finishes sign-up. Signed with the new Firebase user's
 * token. `accountCreated` means the link was already used.
 */
export function sendSignupVerificationEmail(email: string, userName: string) {
  return apiRequest<{ sent?: boolean; accountCreated?: boolean } | null>(
    '/api/auth/send-signup-verification',
    { method: 'POST', body: { email, userName } }
  );
}

// --- Daily logs -----------------------------------------------------------

export function getDailyLogs(
  userId: string,
  filters: { year?: number; month?: number; category?: DailyLogCategory; deleted?: boolean } = {}
) {
  const params = new URLSearchParams();
  if (filters.category) params.set('category', filters.category);
  // The API keeps deleted logs; this asks for those instead of the active ones.
  if (filters.deleted) params.set('deleted', 'true');
  if (filters.year != null && filters.month != null) {
    params.set('year', String(filters.year));
    params.set('month', String(filters.month));
  }
  const query = params.toString();
  return apiRequest<DailyLog[]>(`/api/users/${userId}/daily-logs${query ? `?${query}` : ''}`);
}

export function createDailyLog(userId: string, payload: DailyLogPayload) {
  return apiRequest<DailyLog>(`/api/users/${userId}/daily-logs`, { method: 'POST', body: payload });
}

export function updateDailyLog(userId: string, dailyLogId: string, payload: DailyLogPayload) {
  return apiRequest<DailyLog>(`/api/users/${userId}/daily-logs/${dailyLogId}`, {
    method: 'PUT',
    body: payload,
  });
}

/** Puts a log next to another one, on that date; the API renumbers the date's logs. */
export function moveDailyLog(
  userId: string,
  dailyLogId: string,
  { date, neighborId, side }: DailyLogDrop
) {
  return apiRequest<DailyLog[]>(`/api/users/${userId}/daily-logs/${dailyLogId}/position`, {
    method: 'PUT',
    body: { date, [side === 'before' ? 'beforeId' : 'afterId']: neighborId },
  });
}

export function deleteDailyLog(userId: string, dailyLogId: string) {
  return apiRequest<null>(`/api/users/${userId}/daily-logs/${dailyLogId}`, { method: 'DELETE' });
}

// --- Reminders ------------------------------------------------------------

/** One month of reminders (the API requires the month). */
export function getReminders(userId: string, { year, month }: { year: number; month: number }) {
  const params = new URLSearchParams({ year: String(year), month: String(month) });
  return apiRequest<Reminder[]>(`/api/users/${userId}/reminders?${params}`);
}

export function createReminder(userId: string, payload: ReminderPayload) {
  return apiRequest<Reminder>(`/api/users/${userId}/reminders`, { method: 'POST', body: payload });
}

export function updateReminder(userId: string, reminderId: string, payload: ReminderPayload) {
  return apiRequest<Reminder>(`/api/users/${userId}/reminders/${reminderId}`, {
    method: 'PUT',
    body: payload,
  });
}

export function deleteReminder(userId: string, reminderId: string) {
  return apiRequest<null>(`/api/users/${userId}/reminders/${reminderId}`, { method: 'DELETE' });
}

// --- Holidays -------------------------------------------------------------

export function getCustomHolidays(userId: string, { year }: { year: number }) {
  return apiRequest<CustomHoliday[]>(`/api/users/${userId}/custom-holidays?year=${year}`);
}

export type CustomHolidayPayload = Omit<CustomHoliday, 'id'>;

export function createCustomHoliday(userId: string, payload: CustomHolidayPayload) {
  return apiRequest<CustomHoliday | CustomHoliday[]>(`/api/users/${userId}/custom-holidays`, {
    method: 'POST',
    body: payload,
  });
}

export function updateCustomHoliday(userId: string, id: string, payload: CustomHolidayPayload) {
  return apiRequest<CustomHoliday>(`/api/users/${userId}/custom-holidays/${id}`, {
    method: 'PUT',
    body: payload,
  });
}

export function deleteCustomHoliday(userId: string, id: string) {
  return apiRequest<null>(`/api/users/${userId}/custom-holidays/${id}`, { method: 'DELETE' });
}

// --- Routines -------------------------------------------------------------

export function getRoutines(userId: string) {
  return apiRequest<Routine[]>(`/api/users/${userId}/routines`);
}

export function createRoutine(userId: string, payload: RoutinePayload) {
  return apiRequest<Routine>(`/api/users/${userId}/routines`, { method: 'POST', body: payload });
}

export function updateRoutine(userId: string, id: string, payload: RoutinePayload) {
  return apiRequest<Routine>(`/api/users/${userId}/routines/${id}`, {
    method: 'PUT',
    body: payload,
  });
}

export function deleteRoutine(userId: string, id: string) {
  return apiRequest<null>(`/api/users/${userId}/routines/${id}`, { method: 'DELETE' });
}

// --- Settings -------------------------------------------------------------

/** ksetaria-api userMappers: themeId 1 is Noir (dark), 2 Blanc (light). */
export type UserSettings = {
  themeId: number;
  disableBgAnimation: boolean;
  /** Hides the Ksetral Rift and the Familiar; the old spelling is kept on the API. */
  disableQuestral: boolean;
  /**
   * Whose public holidays the calendar and Home show, as a country code ("SG").
   * Missing from an API older than the setting, which means Singapore.
   */
  holidayCountryCode?: string;
  /** When the user let their familiar use OpenAI (lib/familiarConsent); null until then. */
  familiarAiConsentOn?: string | null;
};

/** What can be saved: consent is given or withdrawn; the API keeps when. */
export type UserSettingsUpdate = Partial<Omit<UserSettings, 'familiarAiConsentOn'>> & {
  familiarAiConsent?: boolean;
};

export function getUserSettings(userId: string) {
  return apiRequest<UserSettings>(`/api/users/${userId}/settings`);
}

/** Saves the fields given; the API leaves the others as they are. */
export function updateUserSettings(userId: string, payload: UserSettingsUpdate) {
  return apiRequest<UserSettings>(`/api/users/${userId}/settings`, {
    method: 'PUT',
    body: payload,
  });
}

export type HolidayCountry = { code: string; name: string };

/** Every country the API has public holidays for, by name. */
export function getHolidayCountries() {
  return apiRequest<HolidayCountry[]>('/api/holidays/countries');
}

/** A country's public holidays over the given years (at most five), oldest first. */
export function getCountryHolidays(country: string, years: number[]) {
  return apiRequest<{ date: string; name: string }[]>(
    `/api/holidays?country=${encodeURIComponent(country)}&years=${years.join(',')}`
  );
}

export type TelegramStatus = { linked: boolean; username: string; botUsername: string };

export function getTelegramStatus(userId: string) {
  return apiRequest<TelegramStatus>(`/api/users/${userId}/telegram`);
}

export function createTelegramLink(userId: string) {
  return apiRequest<{ linkUrl?: string }>(`/api/users/${userId}/telegram/link`, {
    method: 'POST',
    body: {},
  });
}

export function sendTelegramTest(userId: string) {
  return apiRequest<unknown>(`/api/users/${userId}/telegram/test`, { method: 'POST', body: {} });
}

export type BillingSummary = {
  subscription: number;
  status: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasBillingAccount: boolean;
};

export function getBilling(userId: string) {
  return apiRequest<BillingSummary>(`/api/users/${userId}/billing`);
}

/** Stripe-hosted pages: card details never pass through the app. */
export function createCheckoutSession(userId: string) {
  return apiRequest<{ url: string }>(`/api/users/${userId}/billing/checkout-session`, {
    method: 'POST',
    body: {},
  });
}

export function createPortalSession(userId: string) {
  return apiRequest<{ url: string }>(`/api/users/${userId}/billing/portal-session`, {
    method: 'POST',
    body: {},
  });
}

export function cancelSubscription(userId: string) {
  return apiRequest<BillingSummary>(`/api/users/${userId}/billing/cancel`, {
    method: 'POST',
    body: {},
  });
}

export function resumeSubscription(userId: string) {
  return apiRequest<BillingSummary>(`/api/users/${userId}/billing/resume`, {
    method: 'POST',
    body: {},
  });
}

export type PaymentCard = {
  id: string;
  brand: string;
  last4: string;
  expMonth?: number;
  expYear?: number;
  isDefault: boolean;
};

export function getPaymentMethods(userId: string) {
  return apiRequest<PaymentCard[]>(`/api/users/${userId}/billing/payment-methods`);
}

export function setDefaultPaymentMethod(userId: string, id: string) {
  return apiRequest<PaymentCard[]>(`/api/users/${userId}/billing/payment-methods/${id}/default`, {
    method: 'POST',
    body: {},
  });
}

export function removePaymentMethod(userId: string, id: string) {
  return apiRequest<PaymentCard[]>(`/api/users/${userId}/billing/payment-methods/${id}`, {
    method: 'DELETE',
  });
}

// --- Notes ----------------------------------------------------------------

export type NotePayload = { title: string; body: string; accent: string };

/** Every note, the Home draft among them (isDraft). */
export function getNotes(userId: string) {
  return apiRequest<Note[]>(`/api/users/${userId}/notes`);
}

export function createNote(userId: string, payload: NotePayload) {
  return apiRequest<Note>(`/api/users/${userId}/notes`, { method: 'POST', body: payload });
}

export function updateNote(userId: string, noteId: string, payload: NotePayload) {
  return apiRequest<Note>(`/api/users/${userId}/notes/${noteId}`, { method: 'PUT', body: payload });
}

export function deleteNote(userId: string, noteId: string) {
  return apiRequest<null>(`/api/users/${userId}/notes/${noteId}`, { method: 'DELETE' });
}

/** The Home note's draft, kept on the account (204, null, when there is none). */
export function getHomeDraft(userId: string) {
  return apiRequest<Note | null>(`/api/users/${userId}/notes/draft`);
}

/** Saves the Home note's draft; an empty body clears it. */
export function saveHomeDraft(userId: string, body: string) {
  return apiRequest<Note | null>(`/api/users/${userId}/notes/draft`, {
    method: 'PUT',
    body: { body },
  });
}

// --- Profile --------------------------------------------------------------

export function getProfile(userId: string) {
  return apiRequest<Profile>(`/api/users/${userId}/profile`);
}

/** ksetaria-web profileApiUtils toUpdateProfileRequest */
export type ProfileUpdate = {
  fullname: string;
  nickname: string;
  gender: number;
  dateOfBirth: string;
  contactNumber: string;
  address: string;
  city: string;
  country: string;
  postalCode: string;
  profilePicture: string;
};

/** Every field the profile PUT takes, from the profile as it stands. */
export function toProfileUpdate(profile: Profile | null | undefined): ProfileUpdate {
  return {
    fullname: String(profile?.fullname ?? '').trim(),
    nickname: String(profile?.nickname ?? '').trim(),
    gender: Number(profile?.gender) || 0,
    dateOfBirth: String(profile?.dateOfBirth ?? '').trim(),
    contactNumber: String(profile?.contactNumber ?? '').trim(),
    address: String(profile?.address ?? '').trim(),
    city: String(profile?.city ?? '').trim(),
    country: String(profile?.country ?? '').trim(),
    postalCode: String(profile?.postalCode ?? '').trim(),
    profilePicture: String(profile?.profilePicture ?? '').trim(),
  };
}

export function updateProfile(userId: string, payload: ProfileUpdate) {
  return apiRequest<Profile>(`/api/users/${userId}/profile`, { method: 'PUT', body: payload });
}

/** Saves the avatar from the avatar creator; resolves to the updated profile. */
export function updateAvatar(userId: string, avatar: unknown) {
  return apiRequest<Profile>(`/api/users/${userId}/profile/avatar`, {
    method: 'PUT',
    body: avatar,
  });
}
