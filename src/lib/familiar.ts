import { ApiError, apiRequest } from '@/lib/api';
import { Subscription } from '@/lib/types';

/*
 * The familiar: its chat and the user's active familiar, after ksetaria-web's
 * utils/api/familiarApi.js and data/familiarChat.js.
 */

/**
 * The face a familiar makes as it says a line (served with its dialogs): it is
 * animated with this face, and the line is read aloud in the matching tone.
 */
export type FamiliarExpression = 'normal' | 'smile' | 'surprised' | 'hurt';

export type FamiliarDialogs = {
  revealQuote?: string;
  introduction?: string;
  [key: string]: unknown;
};

/** The user's familiar as the API keeps it, or null before they unlock one. */
export type ActiveFamiliar = {
  id: string;
  name: string;
  rarityLabel?: string;
  hasIntroduced?: boolean;
  dialogs?: FamiliarDialogs;
  /** Changes whenever its voice does: the audio kept for it is filed under this. */
  voiceKey?: string;
};

export type FamiliarChatTurn = { role: 'user' | 'assistant'; content: string };

export type FamiliarChatResult = {
  reply?: string;
  actions?: { tool: string; ok: boolean }[];
  usage?: { used: number; limit: number | null };
};

export function sendFamiliarMessage(userId: string, message: string, history: FamiliarChatTurn[]) {
  return apiRequest<FamiliarChatResult>(`/api/users/${userId}/familiar/chat`, {
    method: 'POST',
    body: { message, history },
  });
}

export type FamiliarUsage = NonNullable<FamiliarChatResult['usage']>;

/** This month's allowance as it stands: tokens used, and the limit (null: unlimited). */
export function getFamiliarUsage(userId: string) {
  return apiRequest<FamiliarUsage>(`/api/users/${userId}/familiar/usage`);
}

/**
 * How full the chat's energy bar is: the share of this month's allowance
 * left, 0 to 1 (1 when unlimited); null while it isn't known.
 */
export function familiarEnergy(usage: FamiliarUsage | null | undefined): number | null {
  if (!usage) return null;
  if (usage.limit === null) return 1;
  const limit = Number(usage.limit);
  const used = Number(usage.used);
  if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(used)) return null;
  return Math.min(1, Math.max(0, (limit - used) / limit));
}

/** The query the user's active familiar is kept under. */
export function activeFamiliarKey(userId: string) {
  return ['familiar', userId, 'active'] as const;
}

export async function getActiveFamiliar(userId: string) {
  try {
    return await apiRequest<ActiveFamiliar>(`/api/users/${userId}/familiars/active`);
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 404) return null;
    throw error;
  }
}

/** Records that the familiar has introduced itself; returns it as it now stands. */
export function markFamiliarIntroduced(userId: string, familiarId: string) {
  return apiRequest<ActiveFamiliar>(
    `/api/users/${userId}/familiars/${encodeURIComponent(familiarId)}/introduced`,
    { method: 'PUT' }
  );
}

/** The familiar chat is a paid feature; the API enforces the same line. */
export function hasFamiliarAccess(subscription: number) {
  return Number(subscription) >= Subscription.Pro;
}

const LOW_BALANCE_RATIO = 0.2;

/** Low, not spent: a spent allowance's reply already says so. */
export function isFamiliarBalanceLow(usage: FamiliarChatResult['usage'] | null) {
  const limit = Number(usage?.limit);
  const used = Number(usage?.used);
  if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(used)) return false;
  if (used >= limit) return false;
  return (limit - used) / limit <= LOW_BALANCE_RATIO;
}

export const DEFAULT_FAMILIAR_NAME = 'Qurinoa';
export const FAMILIAR_LAUNCHER_LABEL = 'Familiar';
export const FAMILIAR_LAUNCHER_OPEN_LABEL = 'Open familiar chat';
export const FAMILIAR_LAUNCHER_CLOSE_LABEL = 'Close familiar chat';
export const FAMILIAR_INPUT_PLACEHOLDER = 'Ask Familiar…';
export const FAMILIAR_EMPTY_STATE = 'Chat is empty.';
export const FAMILIAR_SEND_LABEL = 'Send';
export const FAMILIAR_THINKING_LABEL = 'Thinking…';
export const FAMILIAR_LOW_BALANCE_LABEL = 'Familiar Assistance Usage Limit hitting soon!';
export const FAMILIAR_ERROR_FALLBACK =
  'Something went wrong reaching the familiar. Try again in a moment.';
