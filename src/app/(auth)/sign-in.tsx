import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { useContinueWithGoogle } from '@/auth/useContinueWithGoogle';
import {
  AuthInput,
  AuthScreen,
  FooterPrompt,
  FormError,
  GoogleButton,
  PrimaryButton,
  TextLink,
  Wordmark,
} from '@/components/auth/AuthUi';
import { useLeavePage } from '@/components/auth/pageFade';
import type { TextFieldRef } from '@/components/ui';
import { useJourney } from '@/lib/journey';

const WEBSITE = 'https://ksetaria.com';

export default function SignInScreen() {
  const { state, signIn } = useAuth();
  const { enterThroughPortal } = useJourney();
  const [emailOrUsername, setEmailOrUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const passwordRef = useRef<TextFieldRef>(null);
  const { leaving, leave } = useLeavePage();
  const { continueWithGoogle, googleBusy } = useContinueWithGoogle(setError, leave);
  const locked = submitting || googleBusy;

  const errorMessage = error || (state.status === 'signed-out' ? (state.message ?? '') : '');

  async function handleSubmit() {
    if (locked) return;
    if (!emailOrUsername.trim()) return setError('Enter your email or username.');
    if (!password) return setError('Enter your password.');

    setError('');
    setSubmitting(true);
    try {
      // On success the form stays locked: the portal plays, then the app takes over.
      await enterThroughPortal(() => signIn(emailOrUsername, password));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sign-in failed.');
      setSubmitting(false);
    }
  }

  return (
    <AuthScreen leaving={leaving}>
      <>
        <View style={styles.wordmark}>
          <Wordmark />
        </View>

        <AuthInput
          floatingLabel="Email or username"
          value={emailOrUsername}
          onChangeText={(value) => {
            setEmailOrUsername(value);
            setError('');
          }}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          textContentType="username"
          keyboardType="email-address"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          editable={!locked}
        />

        <AuthInput
          ref={passwordRef}
          floatingLabel="Password"
          secureToggle
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            setError('');
          }}
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={handleSubmit}
          editable={!locked}
        />

        <FormError message={errorMessage} />

        <View style={styles.options}>
          <TextLink
            label="Forgot password?"
            onPress={() => WebBrowser.openBrowserAsync(`${WEBSITE}/#forgot-password`)}
          />
        </View>

        <PrimaryButton
          label={submitting ? 'Signing in..' : 'Sign In'}
          onPress={handleSubmit}
          disabled={locked}
        />

        <GoogleButton
          label={googleBusy ? 'Signing in with Google..' : undefined}
          onPress={() => {
            setError('');
            void continueWithGoogle();
          }}
          disabled={locked}
        />

        <FooterPrompt
          text="Haven't become Ksetarian yet?"
          linkLabel="Sign Up Here!"
          onPress={() => leave(() => router.push('/sign-up'))}
        />
      </>
    </AuthScreen>
  );
}

const styles = StyleSheet.create({
  wordmark: { marginBottom: 12 },
  options: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 2 },
});
