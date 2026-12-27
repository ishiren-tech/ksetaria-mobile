import { useQueryClient } from '@tanstack/react-query';
import { FirebaseError } from 'firebase/app';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithCredential,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  ApiError,
  completeGoogleSignup,
  createAuthSession,
  deleteAccount as requestAccountDeletion,
  resolveLoginEmail,
  SERVER_CONNECTION_ERROR,
} from '@/lib/api';
import { auth } from '@/lib/firebase';
import { getGoogleIdToken, signOutOfGoogle } from '@/lib/googleSignIn';
import type { AuthSession, Profile, User } from '@/lib/types';

type AuthState =
  /** Firebase has not yet said whether a user is persisted. */
  | { status: 'loading' }
  | { status: 'signed-out'; message?: string }
  /** Still signed in with Firebase, but the server gave no answer yet: resumeSession asks again. */
  | { status: 'unreachable' }
  | { status: 'signed-in'; user: User; profile: Profile | null };

/** Where "Continue with Google" leaves the person (ksetaria-web's GOOGLE_SIGN_IN_RESULT). */
export type GoogleSignInResult =
  /** The account chooser was closed. */
  | { status: 'cancelled' }
  /** A Ksetaria account: pass the session to startSession, through the portal. */
  | { status: 'signed-in'; session: AuthSession }
  /** Google knows them, Ksetaria not yet: ask for a username (completeGoogleSignUp). */
  | { status: 'needs-username'; email: string; suggestedUsername: string };

type AuthContextValue = {
  state: AuthState;
  signIn: (emailOrUsername: string, password: string) => Promise<void>;
  /** Asks the server again after 'unreachable', and says how it ended. */
  resumeSession: () => Promise<AuthState['status']>;
  /** Google's account chooser, then Firebase, then the Ksetaria session if there is one. */
  signInWithGoogle: () => Promise<GoogleSignInResult>;
  /** Into the app with a session signInWithGoogle found. */
  startSession: (session: AuthSession) => void;
  /** A first Google sign-in's username step: makes the account and signs in. */
  completeGoogleSignUp: (userName: string) => Promise<void>;
  /** Backs out of the username step, signing Firebase and Google out again. */
  cancelGoogleSignUp: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Deletes the signed-in account for good, then signs out. Throws if it could not. */
  deleteAccount: () => Promise<void>;
  /** Replace the cached profile, e.g. after the profile query refetches. */
  setProfile: (profile: Profile) => void;
  /** Replace the cached tier, e.g. after the Adventurer Pass reads the billing summary. */
  setSubscription: (subscription: User['subscription']) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** From ksetaria-web/src/utils/auth/loginUtils.js mapFirebaseAuthError. */
function mapFirebaseAuthError(error: unknown): string {
  const code = error instanceof FirebaseError ? error.code : '';
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-email'
  ) {
    return 'Invalid email/username or password.';
  }
  if (code === 'auth/too-many-requests') return 'Too many attempts. Please try again later.';
  if (code === 'auth/network-request-failed') {
    return 'Could not reach the sign-in service. Check your connection and try again.';
  }
  return error instanceof Error && error.message ? error.message : 'Authentication failed.';
}

/** From ksetaria-web/src/utils/auth/googleAuth.js mapGoogleAuthError. */
function mapGoogleAuthError(error: unknown): string {
  const code = error instanceof FirebaseError ? error.code : '';
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account with this email already exists. Sign in with your username or email and password.';
  }
  if (code === 'auth/operation-not-allowed') return 'Google sign-in is not enabled yet.';
  if (code === 'auth/invalid-credential') return 'Google sign-in failed. Please try again.';
  return mapFirebaseAuthError(error);
}

/** Letters and numbers from the address before the @ (ksetaria-web's suggestUsernameFromEmail). */
function suggestUsernameFromEmail(email: string) {
  return (email.split('@')[0] ?? '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);
}

/** A 404 from /api/auth/session: Firebase knows this person, Ksetaria does not. */
const NO_ACCOUNT_MESSAGE =
  'This account has not finished signing up. Complete sign-up on ksetaria.com, then sign in here.';

/**
 * Whether the server (or Firebase) turned this person away, rather than being
 * out of reach or in trouble: only then are they signed out.
 */
function isRefusal(error: unknown) {
  if (error instanceof ApiError) {
    const { statusCode } = error;
    return statusCode >= 400 && statusCode < 500 && statusCode !== 408 && statusCode !== 429;
  }
  return (
    error instanceof FirebaseError &&
    [
      'auth/user-disabled',
      'auth/user-token-expired',
      'auth/invalid-user-token',
      'auth/user-not-found',
    ].includes(error.code)
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const queryClient = useQueryClient();

  const establishSession = useCallback(async () => {
    try {
      const session: AuthSession = await createAuthSession();
      setState({ status: 'signed-in', user: session.user, profile: session.profile });
    } catch (error) {
      // Being offline, or the server failing, must not sign anyone out.
      if (auth.currentUser && !isRefusal(error)) {
        setState({ status: 'unreachable' });
        throw new Error(SERVER_CONNECTION_ERROR);
      }
      await firebaseSignOut(auth).catch(() => undefined);
      const message =
        error instanceof ApiError && error.statusCode === 404
          ? NO_ACCOUNT_MESSAGE
          : error instanceof Error
            ? error.message
            : 'Sign-in failed.';
      setState({ status: 'signed-out', message });
      throw new Error(message);
    }
  }, []);

  // Restores a persisted Firebase user on launch. Sign-in itself establishes
  // the session directly, so this only handles the cold-start case.
  useEffect(() => {
    let isFirst = true;
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (!isFirst) return;
      isFirst = false;
      if (!firebaseUser) {
        setState({ status: 'signed-out' });
        return;
      }
      establishSession().catch(() => undefined);
    });
    return unsubscribe;
  }, [establishSession]);

  const resumeSession = useCallback(async (): Promise<AuthState['status']> => {
    try {
      await establishSession();
      return 'signed-in';
    } catch {
      return auth.currentUser ? 'unreachable' : 'signed-out';
    }
  }, [establishSession]);

  const signIn = useCallback(
    async (emailOrUsername: string, password: string) => {
      let email: string;
      try {
        ({ email } = await resolveLoginEmail(emailOrUsername.trim(), password));
        await signInWithEmailAndPassword(auth, email, password);
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new Error(mapFirebaseAuthError(error));
      }
      await establishSession();
    },
    [establishSession]
  );

  const startSession = useCallback((session: AuthSession) => {
    setState({ status: 'signed-in', user: session.user, profile: session.profile });
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<GoogleSignInResult> => {
    const idToken = await getGoogleIdToken();
    if (!idToken) return { status: 'cancelled' };
    try {
      await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
    } catch (error) {
      throw new Error(mapGoogleAuthError(error));
    }
    const email = auth.currentUser?.email ?? '';
    try {
      // Not started here: the screen plays the portal first (startSession).
      return { status: 'signed-in', session: await createAuthSession() };
    } catch (error) {
      // 404: a first Google sign-in, or one whose username step was left unfinished.
      if (error instanceof ApiError && error.statusCode === 404) {
        return {
          status: 'needs-username',
          email,
          suggestedUsername: suggestUsernameFromEmail(email),
        };
      }
      await firebaseSignOut(auth).catch(() => undefined);
      throw error;
    }
  }, []);

  const completeGoogleSignUp = useCallback(
    async (userName: string) => {
      if (!auth.currentUser) {
        throw new Error('Your Google sign-in has ended. Please continue with Google again.');
      }
      startSession(await completeGoogleSignup(userName.trim()));
    },
    [startSession]
  );

  const cancelGoogleSignUp = useCallback(async () => {
    await firebaseSignOut(auth).catch(() => undefined);
    await signOutOfGoogle();
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth).catch(() => undefined);
    await signOutOfGoogle();
    queryClient.clear();
    setState({ status: 'signed-out' });
  }, [queryClient]);

  const deleteAccount = useCallback(async () => {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Your sign-in has ended. Please sign in again.');
    await requestAccountDeletion(userId);
    await signOut();
  }, [signOut]);

  const setProfile = useCallback((profile: Profile) => {
    setState((current) => (current.status === 'signed-in' ? { ...current, profile } : current));
  }, []);

  const setSubscription = useCallback((subscription: User['subscription']) => {
    setState((current) =>
      current.status === 'signed-in' && current.user.subscription !== subscription
        ? { ...current, user: { ...current.user, subscription } }
        : current
    );
  }, []);

  const value = useMemo(
    () => ({
      state,
      signIn,
      resumeSession,
      signInWithGoogle,
      startSession,
      completeGoogleSignUp,
      cancelGoogleSignUp,
      signOut,
      deleteAccount,
      setProfile,
      setSubscription,
    }),
    [
      state,
      signIn,
      resumeSession,
      signInWithGoogle,
      startSession,
      completeGoogleSignUp,
      cancelGoogleSignUp,
      signOut,
      deleteAccount,
      setProfile,
      setSubscription,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

/** The signed-in user. Only call from screens behind the signed-in guard. */
export function useSignedInUser(): { user: User; profile: Profile | null } {
  const { state } = useAuth();
  if (state.status !== 'signed-in') throw new Error('No signed-in user');
  return { user: state.user, profile: state.profile };
}
