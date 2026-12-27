import { Image, type ImageProps } from 'expo-image';
import { Children, useContext, useEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  cubicBezier,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pressable } from '@/components/Pressable';
import { RunningRim } from './RunningRim';

import { Icon, type TextFieldRef } from '@/components/ui';
import { useJourney } from '@/lib/journey';
import { fonts } from '@/theme';

import { PRIMARY_BUTTON_FACE, STAR_POINT_CORNERS, NIGHT_GROUND, night } from './authTheme';
import { LOGO_ASPECT, LOGO_LETTERS } from './logo';
import { PagePicturesContext, usePageFade, usePagePictures } from './pageFade';

/*
 * The pieces of ksetaria-web's auth forms (LoginForm, SignUpForm,
 * GoogleAuthButton), sized to the web's narrow-screen rules, in light ink on
 * the frosted glass over the sky gate at night. Unlike the web, the form
 * stands straight on the glass: no card round it and no hero text above it.
 */

// --- Page -------------------------------------------------------------------

/**
 * Fades its content out and swells it a little while the sign-in portal
 * dives, as the web's auth page does (.default-background--diving .auth-page).
 */
export function DiveExit({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const diving = useJourney().portal === 'diving';
  return (
    <Animated.View
      pointerEvents={diving ? 'none' : 'auto'}
      style={[
        style,
        {
          opacity: diving ? 0 : 1,
          transform: [{ scale: diving ? 1.08 : 1 }],
          transitionProperty: ['opacity', 'transform'],
          transitionDuration: [620, 900],
          transitionTimingFunction: ['ease', cubicBezier(0.4, 0, 0.9, 0.6)],
        },
      ]}>
      {children}
    </Animated.View>
  );
}

/** The form over the frosted night; the (auth) layout draws the sky and the glass over it. */
/** The iOS keyboard's motion: its usual duration, and a curve close to its own. */
const KEYBOARD_MS = 250;
const KEYBOARD_EASING = Easing.bezier(0.38, 0.7, 0.125, 1);

export function AuthScreen({
  children,
  leaving,
}: {
  children: ReactNode;
  /** Fading out, on the way to another page (useLeavePage). */
  leaving: boolean;
}) {
  const { loaded, pictures } = usePagePictures();
  const pageFade = usePageFade(leaving, { ready: loaded });
  // On iOS the form makes room for the keyboard as it rises, in step with
  // it: the keyboard's own duration, on a curve close to its own, so the
  // logo and the fields move as one. (KeyboardAvoidingView's layout animation
  // left the logo behind, catching up after.) Android resizes the window for
  // the keyboard itself.
  const { bottom } = useSafeAreaInsets();
  const room = useSharedValue(0);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const show = Keyboard.addListener('keyboardWillShow', (event) => {
      room.value = withTiming(Math.max(0, event.endCoordinates.height - bottom), {
        duration: event.duration || KEYBOARD_MS,
        easing: KEYBOARD_EASING,
      });
    });
    const hide = Keyboard.addListener('keyboardWillHide', (event) => {
      room.value = withTiming(0, {
        duration: event.duration || KEYBOARD_MS,
        easing: KEYBOARD_EASING,
      });
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [room, bottom]);
  const keyboardRoom = useAnimatedStyle(() => ({ paddingBottom: room.value }));
  return (
    <DiveExit style={styles.screen}>
      <Animated.View style={[styles.flex, pageFade]} pointerEvents={leaving ? 'none' : 'auto'}>
        <SafeAreaView style={styles.flex} edges={['top', 'bottom']}>
          <Animated.View style={[styles.flex, keyboardRoom]}>
            <ScrollView
              contentContainerStyle={styles.scroll}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              showsVerticalScrollIndicator={false}>
              <PagePicturesContext value={pictures}>
                <View style={styles.form}>{children}</View>
              </PagePicturesContext>
            </ScrollView>
          </Animated.View>
        </SafeAreaView>
      </Animated.View>
    </DiveExit>
  );
}

/** A picture its page waits for before fading in (pageFade). */
function PageImage(props: ImageProps) {
  const pictures = useContext(PagePicturesContext);
  const isDone = useRef(false);
  useEffect(() => pictures?.add(), [pictures]);
  const finish = () => {
    if (isDone.current) return;
    isDone.current = true;
    pictures?.done();
  };
  return <Image {...props} onLoad={finish} onError={finish} />;
}

/** The Ksetaria logo, as on Start, with the spark divider under it. */
export function Wordmark({ width = 210 }: { width?: number }) {
  return (
    <View style={styles.wordmarkBlock}>
      <View
        style={{ width, height: width / LOGO_ASPECT }}
        accessible
        accessibilityRole="image"
        accessibilityLabel="Ksetaria">
        {LOGO_LETTERS.map((source, index) => (
          <PageImage
            key={index}
            source={source}
            style={StyleSheet.absoluteFill}
            contentFit="contain"
          />
        ))}
      </View>
      <SparkDivider />
    </View>
  );
}

function SparkDivider() {
  return (
    <View
      style={styles.spark}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <View
        style={[
          styles.sparkLine,
          {
            experimental_backgroundImage:
              'linear-gradient(90deg, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 0.3) 60%, rgba(255, 255, 255, 0.5) 100%)',
          },
        ]}
      />
      <PageImage
        source={require('@/assets/images/spark.svg')}
        style={styles.sparkStar}
        contentFit="contain"
        tintColor={night.link}
      />
      <View
        style={[
          styles.sparkLine,
          {
            experimental_backgroundImage:
              'linear-gradient(90deg, rgba(255, 255, 255, 0.5) 0%, rgba(255, 255, 255, 0.3) 40%, rgba(255, 255, 255, 0) 100%)',
          },
        ]}
      />
    </View>
  );
}

export function CardTitle({ children }: { children: string }) {
  return (
    <RNText style={styles.title} accessibilityRole="header">
      {children}
    </RNText>
  );
}

export function CardSubtitle({ children }: { children: string }) {
  return <RNText style={styles.subtitle}>{children}</RNText>;
}

/** A question asked above a sign-up field. */
export function Prompt({ children }: { children: ReactNode }) {
  return <RNText style={styles.prompt}>{children}</RNText>;
}

export function BodyText({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  return <RNText style={[styles.body, style]}>{children}</RNText>;
}

// --- Fields -----------------------------------------------------------------

type AuthInputProps = TextInputProps & {
  /** Floats onto the border once the field has focus or a value, as on the web's sign-in. */
  floatingLabel?: string;
  /** Adds the eye button that shows and hides the value. */
  secureToggle?: boolean;
  ref?: Ref<TextFieldRef>;
};

export function AuthInput({
  floatingLabel,
  secureToggle = false,
  style,
  ...props
}: AuthInputProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const floated = focused || Boolean(props.value);

  return (
    <View>
      <TextInput
        placeholderTextColor={night.fieldText}
        selectionColor={night.fieldFocusBorder}
        cursorColor={night.fieldFocusBorder}
        keyboardAppearance="light"
        {...props}
        placeholder={floatingLabel ? undefined : props.placeholder}
        secureTextEntry={secureToggle ? !revealed : props.secureTextEntry}
        onFocus={(event) => {
          setFocused(true);
          props.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          props.onBlur?.(event);
        }}
        style={[
          styles.input,
          floatingLabel && styles.inputFloating,
          secureToggle && styles.inputWithToggle,
          focused && styles.inputFocused,
          props.editable === false && styles.inputDisabled,
          style,
        ]}
      />
      {floatingLabel ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.floatingLabel,
            floated ? styles.floatingLabelUp : styles.floatingLabelDown,
            {
              transitionProperty: ['top', 'backgroundColor'],
              transitionDuration: 200,
            },
          ]}>
          <Animated.Text
            style={[
              styles.floatingLabelText,
              {
                fontSize: floated ? 11.5 : 13.5,
                color: floated ? night.labelActive : night.fieldText,
                transitionProperty: ['fontSize', 'color'],
                transitionDuration: 200,
              },
            ]}>
            {floatingLabel}
          </Animated.Text>
        </Animated.View>
      ) : null}
      {secureToggle ? (
        <Pressable
          onPress={() => setRevealed((value) => !value)}
          accessibilityRole="button"
          accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
          hitSlop={10}
          style={styles.eye}>
          <Icon
            ios={revealed ? 'eye.slash' : 'eye'}
            android={revealed ? 'visibility_off' : 'visibility'}
            size={19}
            color={night.labelActive}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

/** The red line under a field, or above the form for an error that is no one field's. */
export function FieldError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <RNText style={styles.fieldError} accessibilityRole="alert">
      {message}
    </RNText>
  );
}

export function FormError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <View style={styles.formError} accessibilityRole="alert">
      <RNText style={styles.formErrorText}>{message}</RNText>
    </View>
  );
}

// --- Buttons ----------------------------------------------------------------

type ButtonProps = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** The main action: dark glass with a thin lavender rim, as Start Journey. */
export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  pill = false,
  style,
}: ButtonProps & {
  /** Short and fully rounded, its width fitted to the label (Start Journey). */
  pill?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.primaryShadow,
        pill && styles.pill,
        pressed && styles.pressed,
        disabled && styles.primaryDisabled,
        style,
      ]}>
      <View style={[styles.primaryRing, pill && styles.pill]}>
        <View style={[styles.primaryFace, pill && styles.pillFace]}>
          <RNText style={[styles.primaryLabel, disabled && styles.primaryLabelDisabled]}>
            {label}
          </RNText>
        </View>
        <RunningRim />
      </View>
    </Pressable>
  );
}

/** The quiet button beside a primary one (the web's .dialog-back-button). */
export function SecondaryButton({ label, onPress, disabled = false, style }: ButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.secondary,
        pressed && styles.secondaryPressed,
        disabled && styles.disabled,
        style,
      ]}>
      <RNText style={styles.secondaryLabel}>{label}</RNText>
    </Pressable>
  );
}

/**
 * Back and the primary action, side by side at the same size. Each fills a
 * cell of its own: sharing the row themselves, Back's padding made it wider.
 */
export function ActionRow({ children }: { children: ReactNode }) {
  return (
    <View style={styles.actionRow}>
      {Children.map(children, (button) => (
        <View style={styles.actionCell}>{button}</View>
      ))}
    </View>
  );
}

/** The "or" rule and the Google button under a form. */
export function GoogleButton({
  onPress,
  disabled = false,
  label = 'Continue with Google',
}: {
  onPress: () => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <View style={styles.google}>
      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <RNText style={styles.dividerText}>or</RNText>
        <View style={styles.dividerLine} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        onPress={onPress}
        disabled={disabled}
        style={({ pressed }) => [
          styles.googleButton,
          pressed && styles.googlePressed,
          disabled && styles.disabled,
        ]}>
        <PageImage
          source={require('@/assets/images/google-g.svg')}
          style={styles.googleMark}
          contentFit="contain"
        />
        <RNText style={styles.googleLabel}>{label}</RNText>
      </Pressable>
    </View>
  );
}

export function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" hitSlop={8}>
      {({ pressed }) => (
        <RNText style={[styles.link, pressed && styles.linkPressed]}>{label}</RNText>
      )}
    </Pressable>
  );
}

/** "Haven't become Ksetarian yet? Sign Up" at the foot of the card. */
export function FooterPrompt({
  text,
  linkLabel,
  onPress,
}: {
  text: string;
  linkLabel: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.footer}>
      <RNText style={styles.footerText}>{text}</RNText>
      <Pressable onPress={onPress} accessibilityRole="link" hitSlop={8}>
        {({ pressed }) => (
          <RNText style={[styles.footerLink, pressed && styles.linkPressed]}>{linkLabel}</RNText>
        )}
      </Pressable>
    </View>
  );
}

// --- Styles -----------------------------------------------------------------

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
    paddingVertical: 24,
  },
  form: { width: '100%', maxWidth: 400, alignSelf: 'center', gap: 15 },

  wordmarkBlock: { alignItems: 'center', gap: 8 },
  spark: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '78%',
    height: 16,
  },
  sparkLine: { flex: 1, height: 1 },
  sparkStar: { width: 16, height: 16, marginHorizontal: 4 },
  title: {
    fontFamily: fonts.bold,
    fontSize: 21,
    lineHeight: 27,
    letterSpacing: -0.4,
    color: night.title,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: night.textSecondary,
    textAlign: 'center',
    marginBottom: 10,
  },
  prompt: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 19,
    color: night.textPrimary,
    marginTop: 4,
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    lineHeight: 20,
    color: night.textPrimary,
  },

  input: {
    minHeight: 50,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: night.fieldBorder,
    backgroundColor: night.fieldSurface,
    color: night.textPrimary,
    fontFamily: fonts.regular,
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  inputFloating: { paddingTop: 16, paddingBottom: 10 },
  inputWithToggle: { paddingRight: 50 },
  inputFocused: {
    borderColor: night.fieldFocusBorder,
    boxShadow: `0 0 0 3px ${night.fieldFocusGlow}`,
  },
  inputDisabled: { opacity: 0.7 },
  floatingLabel: {
    position: 'absolute',
    left: 9,
    borderRadius: 6,
    paddingHorizontal: 5,
  },
  floatingLabelDown: { top: 14, backgroundColor: 'rgba(255, 255, 255, 0)' },
  floatingLabelUp: { top: -9, backgroundColor: NIGHT_GROUND },
  floatingLabelText: { fontFamily: fonts.regular },
  eye: {
    position: 'absolute',
    right: 14,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  fieldError: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: night.error,
    marginTop: -6,
  },
  formError: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: night.errorSurface,
  },
  formErrorText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: night.errorStrong,
  },

  primaryShadow: {
    ...STAR_POINT_CORNERS,
    // A faint lavender light round the rim, no drop shadow.
    boxShadow: '0 0 18px rgba(130, 110, 255, 0.2)',
  },
  // Room for the running rim (RunningRim), drawn over this padding.
  primaryRing: { ...STAR_POINT_CORNERS, padding: 1.5 },
  // Round inside the rim too.
  primaryFace: {
    ...STAR_POINT_CORNERS,
    minHeight: 46,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    experimental_backgroundImage: PRIMARY_BUTTON_FACE,
  },
  primaryLabel: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    letterSpacing: -0.15,
    color: '#ffffff',
  },
  // Every corner set, so the star-point corners give way to a full pill.
  pill: {
    borderTopLeftRadius: 999,
    borderTopRightRadius: 999,
    borderBottomRightRadius: 999,
    borderBottomLeftRadius: 999,
  },
  pillFace: {
    borderTopLeftRadius: 999,
    borderTopRightRadius: 999,
    borderBottomRightRadius: 999,
    borderBottomLeftRadius: 999,
    minHeight: 48,
    paddingHorizontal: 40,
  },
  primaryLabelDisabled: { color: 'rgba(255, 255, 255, 0.7)' },
  primaryDisabled: { opacity: 0.72 },
  pressed: { transform: [{ translateY: 1 }] },

  secondary: {
    minHeight: 49,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: night.fieldBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryPressed: {
    borderColor: night.fieldFocusBorder,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  secondaryLabel: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: night.textPrimary,
  },
  disabled: { opacity: 0.6 },
  actionRow: { flexDirection: 'row', gap: 14, marginTop: 4 },
  actionCell: { flex: 1 },

  google: { gap: 12, marginTop: 2 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dividerLine: { flex: 1, height: 1, backgroundColor: night.fieldBorder },
  dividerText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: night.textSecondary,
  },
  googleButton: {
    ...STAR_POINT_CORNERS,
    minHeight: 45,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: night.fieldBorder,
    backgroundColor: night.fieldSurface,
  },
  googlePressed: {
    borderColor: night.fieldFocusBorder,
    transform: [{ translateY: 1 }],
  },
  googleMark: { width: 18, height: 18 },
  googleLabel: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: night.textPrimary,
  },

  link: { fontFamily: fonts.medium, fontSize: 13, color: night.link },
  linkPressed: { color: night.linkPressed },
  footer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    paddingTop: 18,
  },
  footerText: {
    fontFamily: fonts.regular,
    fontSize: 13.5,
    color: night.textSecondary,
  },
  footerLink: { fontFamily: fonts.medium, fontSize: 13.5, color: night.link },
});
