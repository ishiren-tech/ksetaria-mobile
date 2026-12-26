import { SymbolView } from 'expo-symbols';
import type { ComponentProps, ComponentRef, ReactNode, Ref } from 'react';
import {
  ActivityIndicator,
  Text as RNText,
  TextInput,
  View,
  StyleSheet,
  type ColorValue,
  type StyleProp,
  type TextInputProps,
  type TextProps as RNTextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { Pressable } from '@/components/Pressable';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import { fonts, radius, space, type Palette } from '@/theme';

// --- Text -----------------------------------------------------------------

type TextVariant = 'title' | 'heading' | 'body' | 'label' | 'caption';

const makeTextVariants = (palette: Palette): Record<TextVariant, TextStyle> => ({
  title: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34, color: palette.text },
  heading: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24, color: palette.text },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, color: palette.text },
  label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: palette.textMuted },
  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: palette.textDim },
});

/** Text in the theme's ink; a style's own colour still wins. */
export function Text({
  variant = 'body',
  style,
  ...props
}: RNTextProps & { variant?: TextVariant }) {
  const textVariants = useThemedStyles(makeTextVariants);
  return <RNText {...props} style={[textVariants[variant], style]} />;
}

// --- Icon -----------------------------------------------------------------

type SymbolName = ComponentProps<typeof SymbolView>['name'];

/** SF Symbol on iOS, Material Symbol on Android and web. */
export function Icon({
  ios,
  android,
  size = 20,
  color,
}: {
  ios: Extract<SymbolName, string>;
  android: NonNullable<Exclude<SymbolName, string>['android']>;
  size?: number;
  color?: ColorValue;
}) {
  const palette = useTheme();
  return (
    <SymbolView
      name={{ ios, android, web: android }}
      size={size}
      tintColor={color ?? palette.text}
      fallback={<View style={{ width: size, height: size }} />}
    />
  );
}

// --- Surfaces -------------------------------------------------------------

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useThemedStyles(makeStyles);
  return <View style={[styles.card, style]}>{children}</View>;
}

// --- Buttons --------------------------------------------------------------

export function Button({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const isDisabled = disabled || loading;
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const buttonVariants = useThemedStyles(makeButtonVariants);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        buttonVariants[variant],
        pressed && !isDisabled && styles.pressed,
        isDisabled && !loading && styles.disabled,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={variant === 'primary' ? '#fff' : palette.text} />
      ) : (
        <>
          {icon}
          <Text
            style={[
              styles.buttonLabel,
              variant === 'primary' && { color: '#ffffff' },
              variant === 'danger' && { color: palette.danger },
              variant === 'ghost' && { color: palette.accentText },
            ]}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

const makeButtonVariants = (palette: Palette): Record<string, ViewStyle> => ({
  primary: { backgroundColor: palette.accentDeep, borderColor: palette.accent },
  secondary: { backgroundColor: palette.surfaceStrong, borderColor: palette.border },
  danger: { backgroundColor: palette.dangerSoft, borderColor: 'rgba(248, 113, 113, 0.35)' },
  ghost: { backgroundColor: 'transparent', borderColor: 'transparent' },
});

// --- Form fields ----------------------------------------------------------

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.field}>
      <View style={styles.fieldLabelRow}>
        <Text variant="label">{label}</Text>
        {hint ? <Text variant="caption">{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

export type TextFieldRef = ComponentRef<typeof TextInput>;

export function TextField(props: TextInputProps & { ref?: Ref<TextFieldRef> }) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <TextInput
      placeholderTextColor={palette.textDim}
      selectionColor={palette.accent}
      keyboardAppearance={palette.name}
      {...props}
      style={[styles.input, props.multiline && styles.inputMultiline, props.style]}
    />
  );
}

export function ErrorBanner({ message }: { message: string }) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.errorBanner} accessibilityRole="alert">
      <Icon
        ios="exclamationmark.triangle.fill"
        android="warning"
        size={16}
        color={palette.danger}
      />
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: StyleSheet.hairlineWidth,
      borderRadius: radius.lg,
      padding: space.lg,
    },
    button: {
      minHeight: 50,
      borderRadius: radius.md,
      borderWidth: 1,
      paddingHorizontal: space.lg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.sm,
    },
    buttonLabel: { fontFamily: fonts.semibold, fontSize: 16 },
    pressed: { opacity: 0.75, transform: [{ scale: 0.99 }] },
    disabled: { opacity: 0.45 },
    field: { gap: space.sm },
    fieldLabelRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'baseline',
    },
    input: {
      minHeight: 48,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.field,
      color: colors.text,
      fontFamily: fonts.regular,
      fontSize: 16,
      paddingHorizontal: space.md,
      paddingVertical: space.md,
    },
    inputMultiline: { minHeight: 96, textAlignVertical: 'top' },
    errorBanner: {
      flexDirection: 'row',
      gap: space.sm,
      alignItems: 'flex-start',
      backgroundColor: colors.dangerSoft,
      borderColor: 'rgba(248, 113, 113, 0.35)',
      borderWidth: 1,
      borderRadius: radius.md,
      padding: space.md,
    },
    errorText: {
      flex: 1,
      color: colors.name === 'light' ? '#b91c1c' : '#fecaca',
      fontSize: 14,
      lineHeight: 20,
    },
  });
