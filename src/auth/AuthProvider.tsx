import { useQueryClient } from '@tanstack/react-query';
import { FirebaseError } from 'firebase/app';
import {
  onAuthStateChanged,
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

import { ApiError, createAuthSession, resolveLoginEmail } from '@/lib/api';
import { auth } from '@/lib/firebase';
import type { AuthSession, Profile, User } from '@/lib/types';

type AuthState =
  /** Firebase has not yet said whether a user is persisted. */
  | { status: 'loading' }
  | { status: 'signed-out'; message?: string }
  | { status: 'signed-in'; user: User; profile: Profile | null };

type AuthContextValue = {
  state: AuthState;
  signIn: (emailOrUsername: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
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

/** A 404 from /api/auth/session: Firebase knows this person, Ksetaria does not. */
const NO_ACCOUNT_MESSAGE =
  'This account has not finished signing up. Complete sign-up on ksetaria.com, then sign in here.';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const queryClient = useQueryClient();

  const establishSession = useCallback(async () => {
    try {
      const session: AuthSession = await createAuthSession();
      setState({ status: 'signed-in', user: session.user, profile: session.profile });
    } catch (error) {
      // A network failure on launch should not sign a persisted user out; any
      // answer from the server that refuses the session should.
      if (error instanceof ApiError && error.isNetworkError && auth.currentUser) {
        setState({ status: 'signed-out', message: error.message });
        return;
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

  const signIn = useCallback(
    async (emailOrUsername: string, password: string) => {
      let email: string;
      try {
        ({ email } = await resolveLoginEmail(emailOrUsername.trim()));
        await signInWithEmailAndPassword(auth, email, password);
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new Error(mapFirebaseAuthError(error));
      }
      await establishSession();
    },
    [establishSession]
  );

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth).catch(() => undefined);
    queryClient.clear();
    setState({ status: 'signed-out' });
  }, [queryClient]);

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
    () => ({ state, signIn, signOut, setProfile, setSubscription }),
    [state, signIn, signOut, setProfile, setSubscription]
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
