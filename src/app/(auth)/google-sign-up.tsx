import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import {
  ActionRow,
  AuthInput,
  AuthScreen,
  BodyText,
  CardSubtitle,
  CardTitle,
  FieldError,
  PrimaryButton,
  Prompt,
  SecondaryButton,
} from '@/components/auth/AuthUi';
import { useLeavePage } from '@/components/auth/pageFade';
import { useJourney } from '@/lib/journey';
import { checkSignUpAvailability, validateSignUpField, type SignUpValues } from '@/lib/signUp';

/**
 * A first "Continue with Google": Google has said who they are, but there is
 * no Ksetaria account yet, so they choose a username (suggested from their
 * address, as on the website) and the account is made with it.
 */
export default function GoogleSignUpScreen() {
  const { completeGoogleSignUp, cancelGoogleSignUp } = useAuth();
  const { enterThroughPortal } = useJourney();
  const { email, suggested } = useLocalSearchParams<{ email?: string; suggested?: string }>();
  const [userName, setUserName] = useState(suggested ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'' | 'checking' | 'creating'>('');
  // Left any way but by making the account (Back, a swipe back): Google is
  // signed out again, so nothing half-made stays signed in.
  const finished = useRef(false);
  useEffect(
    () => () => {
      if (!finished.current) void cancelGoogleSignUp();
    },
    [cancelGoogleSignUp]
  );

  async function handleCreate() {
    if (busy) return;
    const values: SignUpValues = {
      username: userName,
      email: '',
      password: '',
      confirmPassword: '',
    };
    const invalid = validateSignUpField('username', values);
    if (invalid) return setError(invalid);

    setError('');
    setBusy('checking');
    try {
      await checkSignUpAvailability('username', values);
      setBusy('creating');
      // On success the screen stays locked: the portal plays, then the app takes over.
      await enterThroughPortal(async () => {
        await completeGoogleSignUp(userName);
        finished.current = true;
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not create your account.');
      setBusy('');
    }
  }

  const { leaving, leave } = useLeavePage();
  function handleBack() {
    if (busy) return;
    leave(() => {
      if (router.canGoBack()) router.back();
      else router.replace('/sign-in');
    });
  }

  return (
    <AuthScreen leaving={leaving}>
      <>
        <CardTitle>Create your Ksetaria account</CardTitle>
        <CardSubtitle>One last step to finish signing up with Google.</CardSubtitle>
        {email ? <BodyText>Signed in to Google as {email}.</BodyText> : null}

        <View style={styles.question}>
          <Prompt>What would you like to set as your username?</Prompt>
          <AuthInput
            placeholder="Username"
            value={userName}
            onChangeText={(value) => {
              setUserName(value);
              setError('');
            }}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username-new"
            textContentType="username"
            returnKeyType="go"
            submitBehavior="submit"
            onSubmitEditing={handleCreate}
            editable={busy !== 'creating'}
          />
          <FieldError message={error} />
        </View>

        <ActionRow>
          <SecondaryButton
            label="Back"
            onPress={handleBack}
            disabled={Boolean(busy)}
            style={styles.half}
          />
          <PrimaryButton
            label={
              busy === 'checking'
                ? 'Checking...'
                : busy === 'creating'
                  ? 'Creating...'
                  : 'Create Account'
            }
            onPress={handleCreate}
            disabled={Boolean(busy)}
            style={styles.half}
          />
        </ActionRow>
      </>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  question: { gap: 12 },
  half: { flex: 1 },
});
