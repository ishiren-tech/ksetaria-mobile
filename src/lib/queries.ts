import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { useAuth, useSignedInUser } from '@/auth/AuthProvider';
import {
  deleteNote,
  getNotes,
  updateNote,
  type NotePayload,
  createNote,
  getCustomHolidays,
  getHolidayCountries,
  getUserSettings,
  updateUserSettings,
  type UserSettings,
  type UserSettingsUpdate,
  getRoutines,
  createRoutine,
  updateRoutine,
  deleteRoutine,
  createCustomHoliday,
  updateCustomHoliday,
  deleteCustomHoliday,
  type CustomHolidayPayload,
  getHomeDraft,
  saveHomeDraft,
  createDailyLog,
  createReminder,
  deleteReminder,
  getReminders,
  updateReminder,
  deleteDailyLog,
  getDailyLogs,
  getProfile,
  updateAvatar,
  updateProfile,
  type ProfileUpdate,
  moveDailyLog,
  updateDailyLog,
} from '@/lib/api';
import { compareDailyLogs, type DailyLogDrop } from '@/lib/dailyLogs';
import { DEFAULT_HOLIDAY_COUNTRY, loadPublicHolidays } from '@/lib/holidays';
import { hasRoutinesAccess, type RoutinePayload } from '@/lib/routines';
import type { DailyLogCategory, DailyLogPayload, ReminderPayload } from '@/lib/types';

/**
 * Which logs the Daily Logs page lists, as the web's useDailyLogPage scopes
 * them: a category (or all), a month (or every month while searching), and
 * the active logs or the deleted ones.
 */
export type DailyLogScope = {
  category: DailyLogCategory | null;
  year: number | null;
  month: number | null;
  deleted: boolean;
};

export const queryKeys = {
  dailyLogsAll: (userId: string) => ['dailyLogs', userId] as const,
  dailyLogsList: (userId: string, scope: DailyLogScope) =>
    [
      'dailyLogs',
      userId,
      'list',
      scope.category ?? 'all',
      scope.year ?? 'any',
      scope.month ?? 'any',
      scope.deleted ? 'deleted' : 'active',
    ] as const,
  remindersAll: (userId: string) => ['reminders', userId] as const,
  remindersMonth: (userId: string, year: number, month: number) =>
    ['reminders', userId, year, month] as const,
  customHolidays: (userId: string, year: number) => ['customHolidays', userId, year] as const,
  publicHolidays: (country: string, years: number[]) =>
    ['publicHolidays', country, ...years] as const,
  holidayCountries: ['holidayCountries'] as const,
  notes: (userId: string) => ['notes', userId] as const,
  routines: (userId: string) => ['routines', userId] as const,
  settings: (userId: string) => ['settings', userId] as const,
  homeDraft: (userId: string) => ['notes', userId, 'draft'] as const,
  profile: (userId: string) => ['profile', userId] as const,
};

/** The Daily Logs page's list, sorted as the web sorts it. */
export function useDailyLogList(scope: DailyLogScope) {
  const { user } = useSignedInUser();
  return useQuery({
    queryKey: queryKeys.dailyLogsList(user.userId, scope),
    queryFn: async () => {
      const logs = await getDailyLogs(user.userId, {
        category: scope.category ?? undefined,
        year: scope.year ?? undefined,
        month: scope.month ?? undefined,
        deleted: scope.deleted,
      });
      return [...logs].sort(compareDailyLogs);
    },
  });
}

/** Rewards (XP, coins, rank) change when a status moves to or from Done. */
function useInvalidateAfterWrite() {
  const queryClient = useQueryClient();
  const { user } = useSignedInUser();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.dailyLogsAll(user.userId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.profile(user.userId) }),
    ]);
}

export function useSaveDailyLog() {
  const { user } = useSignedInUser();
  const invalidate = useInvalidateAfterWrite();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: DailyLogPayload }) =>
      id ? updateDailyLog(user.userId, id, payload) : createDailyLog(user.userId, payload),
    onSuccess: invalidate,
  });
}

/** Saves where a log was dragged to: its place in the list, and its date. */
export function useMoveDailyLog() {
  const queryClient = useQueryClient();
  const { user } = useSignedInUser();
  const reload = () =>
    queryClient.invalidateQueries({ queryKey: queryKeys.dailyLogsAll(user.userId) });
  return useMutation({
    mutationFn: ({ id, drop }: { id: string; drop: DailyLogDrop }) =>
      moveDailyLog(user.userId, id, drop),
    onSuccess: reload,
    // The list may have changed on another device. Not waited for, so the log
    // goes back to its place at once.
    onError: () => void reload(),
  });
}

export function useDeleteDailyLog() {
  const { user } = useSignedInUser();
  const invalidate = useInvalidateAfterWrite();
  return useMutation({
    mutationFn: (id: string) => deleteDailyLog(user.userId, id),
    onSuccess: invalidate,
  });
}

export function useProfile() {
  const { user, profile } = useSignedInUser();
  const { setProfile } = useAuth();
  return useQuery({
    queryKey: queryKeys.profile(user.userId),
    queryFn: async () => {
      const next = await getProfile(user.userId);
      setProfile(next);
      return next;
    },
    initialData: profile ?? undefined,
    // The session's copy is from sign-in; fetch a fresh one on first view.
    initialDataUpdatedAt: 0,
  });
}

/** Saves the profile card's edits; the session's copy follows, so the drawer updates too. */
export function useSaveProfile() {
  const queryClient = useQueryClient();
  const { user } = useSignedInUser();
  const { setProfile } = useAuth();
  return useMutation({
    mutationFn: (payload: ProfileUpdate) => updateProfile(user.userId, payload),
    onSuccess: (saved) => {
      setProfile(saved);
      queryClient.setQueryData(queryKeys.profile(user.userId), saved);
    },
  });
}

/** Saves the avatar creator's avatar, and shows it everywhere at once. */
export function useSaveAvatar() {
  const queryClient = useQueryClient();
  const { user } = useSignedInUser();
  const { setProfile } = useAuth();
  return useMutation({
    mutationFn: (avatar: unknown) => updateAvatar(user.userId, avatar),
    onSuccess: (saved) => {
      setProfile(saved);
      queryClient.setQueryData(queryKeys.profile(user.userId), saved);
    },
  });
}

// --- Reminders ------------------------------------------------------------

/** The Reminders page's month, as the web's useReminders loads it. */
export function useReminderList({ year, month }: { year: number; month: number }) {
  const { user } = useSignedInUser();
  return useQuery({
    queryKey: queryKeys.remindersMonth(user.userId, year, month),
    queryFn: () => getReminders(user.userId, { year, month }),
  });
}

function useInvalidateReminders() {
  const queryClient = useQueryClient();
  const { user } = useSignedInUser();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.remindersAll(user.userId) });
}

export function useSaveReminder() {
  const { user } = useSignedInUser();
  const invalidate = useInvalidateReminders();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: ReminderPayload }) =>
      id ? updateReminder(user.userId, id, payload) : createReminder(user.userId, payload),
    onSuccess: invalidate,
  });
}

export function useDeleteReminder() {
  const { user } = useSignedInUser();
  const invalidate = useInvalidateReminders();
  return useMutation({
    mutationFn: (id: string) => deleteReminder(user.userId, id),
    onSuccess: invalidate,
  });
}

/**
 * Several months of active logs at once, sharing the Daily Logs page's cache:
 * Home's week can straddle two months.
 */
export function useDailyLogMonths(months: { year: number; month: number }[]) {
  const { user } = useSignedInUser();
  return useQueries({
    queries: months.map(({ year, month }) => {
      const scope: DailyLogScope = { category: null, year, month, deleted: false };
      return {
        queryKey: queryKeys.dailyLogsList(user.userId, scope),
        queryFn: async () =>
          [...(await getDailyLogs(user.userId, { year, month }))].sort(compareDailyLogs),
      };
    }),
  });
}

// --- Holidays -------------------------------------------------------------

export function useCustomHolidays(year: number) {
  const { user } = useSignedInUser();
  return useQuery({
    queryKey: queryKeys.customHolidays(user.userId, year),
    queryFn: () => getCustomHolidays(user.userId, { year }),
    // Paging a year keeps last year's on screen until the next one arrives.
    placeholderData: keepPreviousData,
  });
}

function useInvalidateCustomHolidays() {
  const queryClient = useQueryClient();
  const { user } = useSignedInUser();
  return () =>
    queryClient.invalidateQueries({ queryKey: ['customHolidays', user.userId] as const });
}

export function useSaveCustomHoliday() {
  const { user } = useSignedInUser();
  const invalidate = useInvalidateCustomHolidays();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: CustomHolidayPayload }) =>
      id
        ? updateCustomHoliday(user.userId, id, payload)
        : createCustomHoliday(user.userId, payload),
    onSuccess: invalidate,
  });
}

export function useDeleteCustomHoliday() {
  const { user } = useSignedInUser();
  const invalidate = useInvalidateCustomHolidays();
  return useMutation({
    mutationFn: (id: string) => deleteCustomHoliday(user.userId, id),
    onSuccess: invalidate,
  });
}

/** The person's holiday country, from their settings: Singapore until they pick another. */
export function useHolidayCountry() {
  const settings = useUserSettings();
  return {
    country: settings.data?.holidayCountryCode ?? DEFAULT_HOLIDAY_COUNTRY,
    // Not read before the settings are, so Singapore's never flash up for someone elsewhere.
    ready: !settings.isPending,
  };
}

/** The public holidays of the person's holiday country for the given years. */
export function usePublicHolidays(years: number[]) {
  const { country, ready } = useHolidayCountry();
  return useQuery({
    queryKey: queryKeys.publicHolidays(country, years),
    queryFn: () => loadPublicHolidays(years, country),
    enabled: ready,
    staleTime: 24 * 60 * 60 * 1000,
    placeholderData: keepPreviousData,
  });
}

/** The countries a holiday country can be picked from; the list hardly ever changes. */
export function useHolidayCountries() {
  return useQuery({
    queryKey: queryKeys.holidayCountries,
    queryFn: getHolidayCountries,
    staleTime: Infinity,
  });
}

// --- Settings -------------------------------------------------------------

/** Appearance settings, shared with the web through the account. */
export function useUserSettings() {
  const { user } = useSignedInUser();
  return useQuery({
    queryKey: queryKeys.settings(user.userId),
    queryFn: () => getUserSettings(user.userId),
    staleTime: 5 * 60 * 1000,
  });
}

export function useSaveUserSettings() {
  const queryClient = useQueryClient();
  const { user } = useSignedInUser();
  return useMutation({
    mutationFn: (payload: UserSettingsUpdate) => updateUserSettings(user.userId, payload),
    onSuccess: (saved, payload) =>
      queryClient.setQueryData<UserSettings>(queryKeys.settings(user.userId), (current) => ({
        ...current,
        ...payload,
        ...saved,
      })),
  });
}

// --- Routines -------------------------------------------------------------

/** Below Pro the API answers 403, so a Free account never asks. */
export function useRoutines() {
  const { user } = useSignedInUser();
  return useQuery({
    queryKey: queryKeys.routines(user.userId),
    queryFn: () => getRoutines(user.userId),
    enabled: hasRoutinesAccess(user.subscription),
  });
}

/**
 * A routine write also writes its reminder and can add today's task, so the
 * reminder and task lists are refetched with the routines.
 */
function useInvalidateRoutines() {
  const queryClient = useQueryClient();
  const { user } = useSignedInUser();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.routines(user.userId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.remindersAll(user.userId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.dailyLogsAll(user.userId) }),
    ]);
}

export function useSaveRoutine() {
  const { user } = useSignedInUser();
  const invalidate = useInvalidateRoutines();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: RoutinePayload }) =>
      id ? updateRoutine(user.userId, id, payload) : createRoutine(user.userId, payload),
    onSuccess: invalidate,
  });
}

export function useDeleteRoutine() {
  const { user } = useSignedInUser();
  const invalidate = useInvalidateRoutines();
  return useMutation({
    mutationFn: (id: string) => deleteRoutine(user.userId, id),
    onSuccess: invalidate,
  });
}

// --- Notes ----------------------------------------------------------------

export function useHomeDraft() {
  const { user } = useSignedInUser();
  return useQuery({
    queryKey: queryKeys.homeDraft(user.userId),
    queryFn: () => getHomeDraft(user.userId),
    staleTime: Infinity,
  });
}

export function useSaveHomeDraft() {
  const { user } = useSignedInUser();
  return useMutation({ mutationFn: (body: string) => saveHomeDraft(user.userId, body) });
}

export function useNotes() {
  const { user } = useSignedInUser();
  return useQuery({ queryKey: queryKeys.notes(user.userId), queryFn: () => getNotes(user.userId) });
}

function useInvalidateNotes() {
  const queryClient = useQueryClient();
  const { user } = useSignedInUser();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.notes(user.userId) });
}

export function useCreateNote() {
  const { user } = useSignedInUser();
  const invalidate = useInvalidateNotes();
  return useMutation({
    mutationFn: (payload: NotePayload) => createNote(user.userId, payload),
    onSuccess: invalidate,
  });
}

export function useUpdateNote() {
  const { user } = useSignedInUser();
  const invalidate = useInvalidateNotes();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: NotePayload }) =>
      updateNote(user.userId, id, payload),
    onSuccess: invalidate,
  });
}

export function useDeleteNote() {
  const { user } = useSignedInUser();
  const invalidate = useInvalidateNotes();
  return useMutation({
    mutationFn: (id: string) => deleteNote(user.userId, id),
    onSuccess: invalidate,
  });
}
