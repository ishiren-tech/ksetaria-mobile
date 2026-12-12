import type { Profile } from '@/lib/types';
import { hasAvatar } from '@/lib/avatar/model';

/*
 * The Administrator's welcome, after ksetaria-web data/welcomeMessagePopup.js
 * and utils/welcome/welcomeMessageValidation.js: once a new adventurer has
 * made their avatar, the Administrator greets them and asks for the name the
 * app will call them by.
 */

export const WELCOME_TITLE = 'MESSAGE FROM ADMIN';

export const WELCOME_PARAGRAPHS = [
  'Welcome to Ksetaria, a mysterious world where your everyday goals in real life become quests, your progress earns experience, and every small victory brings you one step closer to success, to you... and the other you as well.',
  'I’m the Administrator here at Ksetaria. I welcome new adventurers and help them get registered before they begin their journey.',
  'Speaking of which, I don’t believe I caught your name yet.\n\nWhat should I call you?',
] as const;

export const WELCOME_INPUT_PLACEHOLDER = 'Enter your nickname';
export const WELCOME_SUBMIT_LABEL = 'Reply';
export const WELCOME_SAVING_LABEL = 'Saving...';
export const WELCOME_BEGIN_LABEL = 'Begin the Journey';

export const WELCOME_NAME_MAX_LENGTH = 10;
export const WELCOME_NAME_REQUIRED = 'Your name is yet to be written...';
export const WELCOME_NAME_TOO_LONG =
  'Hmm... that’s quite a name! How about something a little shorter, only up to 10 characters?';
export const WELCOME_SAVE_ERROR = 'Unable to save your name right now. Please try again.';

const REGISTRATION_COMPLETE =
  'Your registration is complete.\n\nYou will now be known as {nickname}.\nThe journey of your other self as a Ksetarian begins now.\nBefore long, the secrets of Ksetaria will slowly reveal themselves to you.\n\nGood luck on the quests ahead.';

/** After the avatar creator closes, before the Administrator speaks. */
export const WELCOME_OPEN_DELAY_MS = 1200;

const hasText = (value: unknown) => Boolean(String(value ?? '').trim());

/** The welcome comes after the avatar creator, for someone not yet named. */
export function needsWelcome(profile: Profile | null | undefined) {
  return (
    hasAvatar(profile?.avatar) && (!hasText(profile?.fullname) || !hasText(profile?.nickname))
  );
}

/** What the Administrator says back to a name that won't do, or '' if it will. */
export function validateWelcomeName(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return WELCOME_NAME_REQUIRED;
  if (trimmed.length > WELCOME_NAME_MAX_LENGTH) return WELCOME_NAME_TOO_LONG;
  return '';
}

export function registrationCompleteMessage(nickname: string) {
  return REGISTRATION_COMPLETE.replace('{nickname}', nickname.trim());
}
