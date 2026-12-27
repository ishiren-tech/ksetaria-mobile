import { router } from 'expo-router';
import { useCallback, useState } from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { GOOGLE_NOT_SET_UP_MESSAGE, isGoogleSignInSetUp } from '@/lib/googleSignIn';
import { useJourney } from '@/lib/journey';

/**
 * "Continue with Google", for sign-in and sign-up alike: Google's account
 * chooser, then in through the portal with a Ksetaria account, or on to
 * choosing a username (google-sign-up) without one, once `leave` has faded the
 * page out. Errors go to `onError`.
 */
export function useContinueWithGoogle(
  onError: (message: string) => void,
  leave: (go: () => void) => void
) {
  const { signInWithGoogle, startSession } = useAuth();
  const { enterThroughPortal } = useJourney();
  const [busy, setBusy] = useState(false);

  const continueWithGoogle = useCallback(async () => {
    if (!isGoogleSignInSetUp()) return onError(GOOGLE_NOT_SET_UP_MESSAGE);
    setBusy(true);
    try {
      const result = await signInWithGoogle();
      if (result.status === 'cancelled') return setBusy(false);
      if (result.status === 'needs-username') {
        setBusy(false);
        leave(() =>
          router.push({
            pathname: '/google-sign-up',
            params: { email: result.email, suggested: result.suggestedUsername },
          })
        );
        return;
      }
      // On success the screen stays locked: the portal plays, then the app takes over.
      await enterThroughPortal(async () => startSession(result.session));
    } catch (error) {
      setBusy(false);
      onError(error instanceof Error ? error.message : 'Google sign-in failed. Please try again.');
    }
  }, [signInWithGoogle, startSession, enterThroughPortal, onError, leave]);

  return { continueWithGoogle, googleBusy: busy };
}
