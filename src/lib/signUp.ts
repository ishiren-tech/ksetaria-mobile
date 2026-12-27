import { FirebaseError } from 'firebase/app';
import { createUserWithEmailAndPassword, signOut } from 'firebase/auth';

import {
  ApiError,
  checkEmailAvailability,
  checkUsernameAvailability,
  sendSignupVerificationEmail,
} from '@/lib/api';
import { auth } from '@/lib/firebase';

/*
 * Email sign-up, as ksetaria-web does it (utils/signup/signUpUtils.js and
 * data/signUpValidation.js): one question at a time, the username and email
 * checked with the API as each is answered, then a Firebase user is created
 * and the API emails a link. Opening that link (on the website, on any device)
 * creates the Ksetaria account; after that the person signs in here.
 */

export type SignUpFieldName = 'username' | 'email' | 'password' | 'confirmPassword';
export type SignUpValues = Record<SignUpFieldName, string>;

export const SIGN_UP_FIELDS: {
  name: SignUpFieldName;
  label: string;
  prompt: string;
}[] = [
  {
    name: 'username',
    label: 'Username',
    prompt: 'What would you like to set as your username?',
  },
  {
    name: 'email',
    label: 'Email',
    prompt: 'What email should we use for your account?',
  },
  {
    name: 'password',
    label: 'Password',
    prompt: 'Create a password for your account.',
  },
  {
    name: 'confirmPassword',
    label: 'Confirm password',
    prompt: 'Please confirm your password.',
  },
];

const EMPTY_MESSAGES: Record<SignUpFieldName, string> = {
  username: 'Please enter a username.',
  email: 'Please enter an email address.',
  password: 'Please enter a password.',
  confirmPassword: 'Please confirm your password.',
};

const USERNAME_PATTERN = /^[a-zA-Z0-9]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const PASSWORD_RULES_MESSAGE = [
  'Password must be',
  '✓ 8 or more characters',
  '✓ Uppercase & lowercase letters',
  '✓ At least one number',
  '✓ At least one special character',
].join('\n');

export const EMAIL_TAKEN_MESSAGE = 'This email is already registered.';
export const EMAIL_GOOGLE_MESSAGE =
  'This email is registered with Google. Use Continue with Google instead.';
export const USERNAME_TAKEN_MESSAGE = 'This username is already taken.';

function isValidEmail(email: string): boolean {
  if (!EMAIL_PATTERN.test(email)) return false;
  const at = email.indexOf('@');
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const badDots = (part: string) =>
    part.startsWith('.') || part.endsWith('.') || part.includes('..');
  return !badDots(local) && !badDots(domain);
}

function isStrongPassword(password: string): boolean {
  return (
    password.length >= 8 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

/** The message for one field, or '' when it is fine. */
export function validateSignUpField(name: SignUpFieldName, values: SignUpValues): string {
  const value = name === 'username' || name === 'email' ? values[name].trim() : values[name];
  if (!value) return EMPTY_MESSAGES[name];

  switch (name) {
    case 'username':
      return USERNAME_PATTERN.test(value)
        ? ''
        : 'Username can only contain letters and numbers. No symbols or spaces.';
    case 'email':
      return isValidEmail(value) ? '' : 'Please enter a valid email address.';
    case 'password':
      return isStrongPassword(value) ? '' : PASSWORD_RULES_MESSAGE;
    case 'confirmPassword':
      return value === values.password ? '' : 'Passwords do not match.';
  }
}

/** Throws with the message to show under the field when the username or email is taken. */
export async function checkSignUpAvailability(name: SignUpFieldName, values: SignUpValues) {
  try {
    if (name === 'username') await checkUsernameAvailability(values.username.trim());
    if (name === 'email') await checkEmailAvailability(values.email.trim());
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 409) {
      if (name === 'username') throw new Error(USERNAME_TAKEN_MESSAGE);
      throw new Error(
        error.message === EMAIL_GOOGLE_MESSAGE ? EMAIL_GOOGLE_MESSAGE : EMAIL_TAKEN_MESSAGE
      );
    }
    throw error;
  }
}

/** A failure that belongs under one field, so the form can go back to it. */
export class SignUpFieldError extends Error {
  constructor(
    readonly field: SignUpFieldName,
    message: string
  ) {
    super(message);
    this.name = 'SignUpFieldError';
  }
}

function mapCreateUserError(error: unknown): Error {
  const code = error instanceof FirebaseError ? error.code : '';
  if (code === 'auth/email-already-in-use')
    return new SignUpFieldError('email', EMAIL_TAKEN_MESSAGE);
  if (code === 'auth/invalid-email') {
    return new SignUpFieldError('email', 'Please enter a valid email address.');
  }
  if (code === 'auth/weak-password')
    return new SignUpFieldError('password', PASSWORD_RULES_MESSAGE);
  if (code === 'auth/network-request-failed') {
    return new Error('Could not reach the sign-up service. Check your connection and try again.');
  }
  return error instanceof Error && error.message
    ? error
    : new Error('Unable to create your account.');
}

export type VerificationResult = { accountCreated: boolean };

/**
 * Creates the Firebase user and sends the verification email. The new user
 * stays signed in to Firebase only so the email can be resent; call
 * endSignUpSession once the person leaves the sign-up screen.
 */
export async function requestSignUpVerification(values: SignUpValues): Promise<VerificationResult> {
  const username = values.username.trim();
  const email = values.email.trim();

  await checkSignUpAvailability('username', values).catch((error: Error) => {
    throw new SignUpFieldError('username', error.message);
  });
  await checkSignUpAvailability('email', values).catch((error: Error) => {
    throw new SignUpFieldError('email', error.message);
  });

  // Coming back to the form after the email went out: the Firebase user for
  // this address already exists and is still signed in, so just send again.
  const current = auth.currentUser;
  if (!current || current.email?.toLowerCase() !== email.toLowerCase()) {
    if (current) await signOut(auth);
    try {
      await createUserWithEmailAndPassword(auth, email, values.password);
    } catch (error) {
      throw mapCreateUserError(error);
    }
  }

  return sendVerification(email, username);
}

export async function resendSignUpVerification(email: string, username: string) {
  if (!auth.currentUser) {
    throw new Error('Please start sign up again to get a new email.');
  }
  return sendVerification(email, username);
}

async function sendVerification(email: string, username: string): Promise<VerificationResult> {
  try {
    const response = await sendSignupVerificationEmail(email, username);
    return { accountCreated: Boolean(response?.accountCreated) };
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 409) {
      throw new SignUpFieldError('email', error.message || EMAIL_TAKEN_MESSAGE);
    }
    throw error;
  }
}

/**
 * Signing up signs the new Firebase user in so the email can be sent. That
 * sign-in is ended when the person leaves sign-up, so the app never starts up
 * as a half-made account; they sign in once the link has been opened.
 */
export async function endSignUpSession() {
  // Only an email sign-up's own user: someone who came in with Google from
  // this screen is signed in for real (or on to choosing a username).
  const user = auth.currentUser;
  if (user && !user.providerData.some((provider) => provider.providerId === 'google.com')) {
    await signOut(auth).catch(() => undefined);
  }
}

/** "abcxxxxx@example.com", as the web shows the address it sent to. */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at <= 3) return email;
  return `${email.slice(0, 3)}${'x'.repeat(at - 3)}${email.slice(at)}`;
}
