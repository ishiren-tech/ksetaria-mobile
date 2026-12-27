import type { Profile } from '@/lib/types';
import { hasAvatar } from '@/lib/avatar/model';

/*
 * The Administrator's welcome, after ksetaria-web data/welcomeMessagePopup.js
 * and utils/welcome/welcomeMessageValidation.js. The Administrator greets a new
 * adventurer and sends them to make their avatar, then, once it is made,
 * admires it and asks for the name the app will call them by.
 */

export const WELCOME_TITLE = 'MESSAGE FROM ADMIN';

/** Before the avatar creator: the last line sends them to it. */
export const WELCOME_INTRO = [
  'Welcome to Ksetaria, a mysterious world on the brink of a great danger.',
  'Here, your real-life accomplishments become your avatar’s strength. Every task you complete and every goal you achieve grants your avatar experience.',
  'Two worlds, one shared journey.',
  'I’m the Administrator here at Ksetaria. I welcome new adventurers and help them get registered before they begin their journey.',
  'Hmm... I wonder how your avatar looks like in Ksetaria.',
] as const;

/** After the avatar is saved: the last line asks for their name. */
export const WELCOME_AFTER_AVATAR = [
  'Oho! Marvelous!',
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

/** After the app opens, or the avatar creator closes, before the Administrator speaks. */
export const WELCOME_OPEN_DELAY_MS = 1200;
/** Between the message closing and the avatar creator opening, so the two never overlap. */
export const WELCOME_TO_CREATOR_DELAY_MS = 450;

const hasText = (value: unknown) => Boolean(String(value ?? '').trim());

/** The name question, for someone with an avatar who is not yet named. */
export function needsWelcome(profile: Profile | null | undefined) {
  return hasAvatar(profile?.avatar) && (!hasText(profile?.fullname) || !hasText(profile?.nickname));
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
