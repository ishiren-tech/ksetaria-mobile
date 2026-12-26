import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, SlideInLeft, SlideInRight } from 'react-native-reanimated';

import { Pressable } from '@/components/Pressable';
import { useContinueWithGoogle } from '@/auth/useContinueWithGoogle';
import {
  ActionRow,
  AuthInput,
  AuthScreen,
  BodyText,
  CardSubtitle,
  CardTitle,
  FieldError,
  FooterPrompt,
  FormError,
  GoogleButton,
  PrimaryButton,
  Prompt,
  SecondaryButton,
} from '@/components/auth/AuthUi';
import { night } from '@/components/auth/authTheme';
import { useLeavePage } from '@/components/auth/pageFade';
import { Icon, type TextFieldRef } from '@/components/ui';
import { ApiError } from '@/lib/api';
import {
  SIGN_UP_FIELDS,
  SignUpFieldError,
  checkSignUpAvailability,
  endSignUpSession,
  maskEmail,
  requestSignUpVerification,
  resendSignUpVerification,
  validateSignUpField,
  type SignUpValues,
} from '@/lib/signUp';
import { fonts } from '@/theme';

const RESEND_COOLDOWN_SECONDS = 30;

type Stage = 'form' | 'check-email' | 'created';

const EMPTY_VALUES: SignUpValues = {
  username: '',
  email: '',
  password: '',
  confirmPassword: '',
};

export default function SignUpScreen() {
  const [stage, setStage] = useState<Stage>('form');
  const [values, setValues] = useState<SignUpValues>(EMPTY_VALUES);

  // The Firebase user sign-up creates only lives as long as this screen.
  useEffect(() => () => void endSignUpSession(), []);

  const { leaving, leave } = useLeavePage();
  function goToSignIn() {
    leave(() => {
      if (router.canGoBack()) router.back();
      else router.replace('/sign-in');
    });
  }

  return (
    <AuthScreen leaving={leaving}>
      <>
        {stage === 'created' ? (
          <AccountCreated onSignIn={goToSignIn} />
        ) : (
          <>
            <CardTitle>Create your Ksetaria account</CardTitle>
            <CardSubtitle>Stay on top of your day—tasks and reminders in one place.</CardSubtitle>
            {stage === 'form' ? (
              <SignUpForm
                values={values}
                onChange={setValues}
                onSent={(result) => setStage(result.accountCreated ? 'created' : 'check-email')}
                onSignIn={goToSignIn}
                leave={leave}
              />
            ) : (
              <CheckEmail
                email={values.email.trim()}
                username={values.username.trim()}
                onBack={() => setStage('form')}
                onAccountCreated={() => setStage('created')}
                onSignIn={goToSignIn}
              />
            )}
          </>
        )}
      </>
    </AuthScreen>
  );
}

// --- One question at a time -------------------------------------------------

function SignUpForm({
  values,
  onChange,
  onSent,
  onSignIn,
  leave,
}: {
  values: SignUpValues;
  onChange: (values: SignUpValues) => void;
  onSent: (result: { accountCreated: boolean }) => void;
  onSignIn: () => void;
  /** Fades the page out, then moves on (useLeavePage). */
  leave: (go: () => void) => void;
}) {
  // The first question comes in with the page; the ones after it slide in.
  // Coming back from "check your email" lands on the last question.
  const [index, setIndex] = useState(() =>
    values.confirmPassword ? SIGN_UP_FIELDS.length - 1 : 0
  );
  const [direction, setDirection] = useState<'forward' | 'backward' | null>(
    values.confirmPassword ? 'forward' : null
  );
  const [fieldError, setFieldError] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState<'' | 'checking' | 'sending'>('');
  const inputRef = useRef<TextFieldRef>(null);
  const showGoogleError = useCallback(
    (message: string) => Alert.alert('Google sign-up', message),
    []
  );
  const { continueWithGoogle, googleBusy } = useContinueWithGoogle(showGoogleError, leave);

  const field = SIGN_UP_FIELDS[index];
  const isFirst = index === 0;
  const isLast = index === SIGN_UP_FIELDS.length - 1;
  const isPassword = field.name === 'password' || field.name === 'confirmPassword';

  function move(to: number) {
    setDirection(to > index ? 'forward' : 'backward');
    setFieldError('');
    setIndex(to);
  }

  async function handleContinue() {
    if (busy) return;
    setFormError('');
    const error = validateSignUpField(field.name, values);
    if (error) return setFieldError(error);

    if (!isLast) {
      if (field.name === 'username' || field.name === 'email') {
        setBusy('checking');
        try {
          await checkSignUpAvailability(field.name, values);
        } catch (caught) {
          setFieldError(
            caught instanceof Error ? caught.message : 'Unable to verify availability.'
          );
          return;
        } finally {
          setBusy('');
        }
      }
      move(index + 1);
      return;
    }

    setBusy('sending');
    try {
      onSent(await requestSignUpVerification(values));
    } catch (caught) {
      if (caught instanceof SignUpFieldError) {
        const target = SIGN_UP_FIELDS.findIndex((item) => item.name === caught.field);
        move(target);
        setFieldError(caught.message);
      } else {
        setFormError(
          caught instanceof ApiError || caught instanceof Error
            ? caught.message
            : 'Unable to send the verification email right now.'
        );
      }
    } finally {
      setBusy('');
    }
  }

  function handleBack() {
    if (busy) return;
    setFormError('');
    if (isFirst) onSignIn();
    else move(index - 1);
  }

  const entering = direction
    ? (direction === 'forward' ? SlideInRight : SlideInLeft).duration(280)
    : undefined;

  return (
    <>
      <FormError message={formError} />

      <Animated.View key={field.name} entering={entering} style={styles.question}>
        <Prompt>{field.prompt}</Prompt>
        <AuthInput
          ref={inputRef}
          placeholder={field.label}
          value={values[field.name]}
          onChangeText={(value) => {
            onChange({ ...values, [field.name]: value });
            setFieldError('');
            setFormError('');
          }}
          secureToggle={isPassword}
          autoFocus={!isFirst}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={field.name === 'email' ? 'email-address' : 'default'}
          autoComplete={
            field.name === 'username'
              ? 'username-new'
              : field.name === 'email'
                ? 'email'
                : 'new-password'
          }
          textContentType={
            field.name === 'username'
              ? 'username'
              : field.name === 'email'
                ? 'emailAddress'
                : 'newPassword'
          }
          returnKeyType={isLast ? 'go' : 'next'}
          submitBehavior="submit"
          onSubmitEditing={handleContinue}
          editable={busy !== 'sending'}
        />
        <FieldError message={fieldError} />
      </Animated.View>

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
              : busy === 'sending'
                ? 'Sending email...'
                : isLast
                  ? 'Create Account'
                  : 'Continue'
          }
          onPress={handleContinue}
          disabled={Boolean(busy)}
          style={styles.half}
        />
      </ActionRow>

      {/* Only beside the first question, as on the web: a step in, the person
          has chosen email sign-up. */}
      {isFirst ? (
        <GoogleButton
          label={googleBusy ? 'Signing in with Google..' : undefined}
          disabled={Boolean(busy) || googleBusy}
          onPress={() => void continueWithGoogle()}
        />
      ) : null}

      <FooterPrompt text="Already have an account?" linkLabel="Sign In Here!" onPress={onSignIn} />
    </>
  );
}

// --- Check your email -------------------------------------------------------

function CheckEmail({
  email,
  username,
  onBack,
  onAccountCreated,
  onSignIn,
}: {
  email: string;
  username: string;
  onBack: () => void;
  onAccountCreated: () => void;
  onSignIn: () => void;
}) {
  const [showEmail, setShowEmail] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const masked = maskEmail(email);
  const canToggle = masked !== email;

  async function handleResend() {
    setError('');
    setResending(true);
    try {
      const result = await resendSignUpVerification(email, username);
      if (result.accountCreated) onAccountCreated();
      else setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to resend the verification email right now.'
      );
    } finally {
      setResending(false);
    }
  }

  return (
    <Animated.View entering={FadeIn.duration(280)} style={styles.checkEmail}>
      <FormError message={error} />
      <View style={styles.sentTo}>
        <BodyText>We&apos;ve sent a verification email to </BodyText>
        <View style={styles.addressRow}>
          <Text style={styles.address}>{showEmail || !canToggle ? email : masked}</Text>
          {canToggle ? (
            <Pressable
              onPress={() => setShowEmail((value) => !value)}
              accessibilityRole="button"
              accessibilityLabel={showEmail ? 'Hide email address' : 'Show email address'}
              hitSlop={10}>
              <Icon
                ios={showEmail ? 'eye.slash' : 'eye'}
                android={showEmail ? 'visibility_off' : 'visibility'}
                size={17}
                color={night.labelActive}
              />
            </Pressable>
          ) : null}
        </View>
      </View>
      <BodyText style={styles.hint}>
        Didn&apos;t receive it? Check your spam folder, or open the link on any device once it
        arrives.
      </BodyText>

      <ActionRow>
        <SecondaryButton
          label="Back to sign up"
          onPress={onBack}
          disabled={resending}
          style={styles.half}
        />
        <PrimaryButton
          label={
            resending ? 'Sending...' : cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend email'
          }
          onPress={handleResend}
          disabled={resending || cooldown > 0}
          style={styles.half}
        />
      </ActionRow>

      <FooterPrompt text="Already have an account?" linkLabel="Sign In Here!" onPress={onSignIn} />
    </Animated.View>
  );
}

// --- Done -------------------------------------------------------------------

function AccountCreated({ onSignIn }: { onSignIn: () => void }) {
  return (
    <Animated.View entering={FadeIn.duration(280)} style={styles.created}>
      <View style={styles.check}>
        <Icon ios="checkmark" android="check" size={30} color={night.success} />
      </View>
      <CardTitle>Account Created!</CardTitle>
      <CardSubtitle>
        Your email is verified and your account is ready. Sign in on this device with your email and
        password.
      </CardSubtitle>
      <PrimaryButton label="Go to Login" onPress={onSignIn} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  question: { gap: 12 },
  half: { flex: 1 },
  checkEmail: { gap: 15 },
  sentTo: { gap: 6 },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  address: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: night.textPrimary,
    flexShrink: 1,
  },
  hint: { opacity: 0.9 },
  created: { gap: 15, alignItems: 'stretch' },
  check: {
    alignSelf: 'center',
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 1.5,
    borderColor: 'rgba(22, 163, 74, 0.55)',
    backgroundColor: 'rgba(22, 163, 74, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
