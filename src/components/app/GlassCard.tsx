import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon, Text } from '@/components/ui';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * The glass card ksetaria-web opens for a record's details, and to add or
 * edit one (.add-reminder-card, colours from themes/noir/add-reminder-card.css):
 * a frosted card over the page, blurred behind it, the record's icon or the card's title on
 * the left of its header with Edit / Delete / Close on the right, the fields,
 * and Delete / Cancel / Save along the foot.
 *
 * Render GlassCardFrame as a Modal's only child: a closed Modal unmounts it,
 * so a form inside starts afresh on every opening.
 */

export const EMPTY_DISPLAY = '—';

/** The card's glass, by theme (Blanc's .add-reminder-card__overlay in light). */
export const glassColors = (palette: Palette) =>
  palette.name === 'light'
    ? {
        surface: 'rgba(255, 255, 255, 0.88)',
        border: 'rgba(15, 23, 42, 0.14)',
        field: '#ffffff',
        fieldBorder: 'rgba(15, 23, 42, 0.14)',
        label: 'rgba(71, 85, 105, 0.95)',
        muted: 'rgba(100, 116, 139, 0.9)',
        placeholder: 'rgba(100, 116, 139, 0.7)',
      }
    : {
        surface: 'rgba(255, 255, 255, 0.12)',
        border: 'rgba(255, 255, 255, 0.28)',
        field: 'rgba(15, 23, 42, 0.32)',
        fieldBorder: 'rgba(255, 255, 255, 0.16)',
        // Grey, on details and forms alike.
        label: 'rgba(148, 163, 184, 0.95)',
        muted: 'rgba(226, 232, 240, 0.78)',
        placeholder: 'rgba(226, 232, 240, 0.45)',
      };

/** The current theme's card glass. */
export function useGlass() {
  return useThemedStyles(glassColors);
}

export function GlassCardFrame({
  title,
  leading,
  onClose,
  onEdit,
  onDelete,
  editLabel = 'Edit',
  error,
  footer,
  children,
}: {
  title: string;
  /** Shown instead of the title: a details card's category icon. */
  leading?: ReactNode;
  onClose: () => void;
  /** Details cards: the pencil and bin in the header. */
  onEdit?: () => void;
  onDelete?: () => void;
  editLabel?: string;
  error?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.scrim}>
      {/* The page behind, blurred under a light tint. */}
      <BlurView style={StyleSheet.absoluteFill} intensity={35} tint={palette.blurTint} />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityLabel={`Close ${title}`}
      />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']} pointerEvents="box-none">
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.center}
          pointerEvents="box-none">
          <View style={styles.card} accessibilityViewIsModal accessibilityLabel={title}>
            <BlurView style={StyleSheet.absoluteFill} intensity={30} tint={palette.blurTint} />
            <View style={[StyleSheet.absoluteFill, styles.cardGlass]} />

            <View style={styles.header}>
              {leading ?? <Text style={styles.title}>{title}</Text>}
              <View style={styles.headerActions}>
                {onEdit ? (
                  <HeaderIcon ios="pencil" android="edit" label={editLabel} onPress={onEdit} />
                ) : null}
                {onDelete ? (
                  <HeaderIcon ios="trash" android="delete" label="Delete" onPress={onDelete} />
                ) : null}
                <HeaderIcon
                  ios="xmark"
                  android="close"
                  label={`Close ${title}`}
                  onPress={onClose}
                />
              </View>
            </View>

            <ScrollView
              contentContainerStyle={styles.body}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              {children}
              {error ? (
                <Text style={styles.error} accessibilityRole="alert">
                  {error}
                </Text>
              ) : null}
            </ScrollView>

            {footer}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

/** Delete (when editing) on the left; Cancel and the save button on the right. */
export function GlassCardFooter({
  submitLabel,
  onSubmit,
  onCancel,
  onDelete,
  disabled,
}: {
  submitLabel: string;
  onSubmit: () => void;
  onCancel: () => void;
  onDelete?: () => void;
  disabled?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.actions, onDelete && styles.actionsSplit]}>
      {onDelete ? (
        <CardButton label="Delete" tone="danger" onPress={onDelete} disabled={disabled} />
      ) : null}
      <View style={styles.actionsEnd}>
        <CardButton label="Cancel" tone="ghost" onPress={onCancel} disabled={disabled} />
        <CardButton label={submitLabel} tone="primary" onPress={onSubmit} disabled={disabled} />
      </View>
    </View>
  );
}

/** A details card's heading: the record's title. */
export function CardHeading({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return <Text style={styles.heading}>{children}</Text>;
}

/** Two fields side by side, as the web's .add-reminder-card__row. */
export function CardRow({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return <View style={styles.row}>{children}</View>;
}

export function ReadField({ label, children }: { label: string; children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.field}>
      <Text style={[styles.label, styles.labelDetails]}>{label}</Text>
      <Text style={styles.value}>{children}</Text>
    </View>
  );
}

export function FormField({ label, children }: { label: string; children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

/** The card's text field; `multiline` makes it the remarks box. */
export function CardTextInput(props: TextInputProps) {
  const glass = useGlass();
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <TextInput
      placeholderTextColor={glass.placeholder}
      keyboardAppearance={palette.name}
      selectionColor={palette.accent}
      {...props}
      style={[styles.input, props.multiline && styles.textarea, props.style]}
    />
  );
}

const makeCardStyles = (palette: Palette) => {
  const glass = glassColors(palette);
  return StyleSheet.create({
    input: {
      minHeight: 44,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: glass.fieldBorder,
      backgroundColor: glass.field,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: palette.text,
      fontFamily: fonts.regular,
      fontSize: 15,
    },
    inputPressed: { borderColor: 'rgba(139, 92, 246, 0.55)' },
    placeholderText: { fontFamily: fonts.regular, fontSize: 15, color: glass.placeholder },
  });
};

/** The card's shared field styles, for the forms built on it. */
export function useCardStyles() {
  return useThemedStyles(makeCardStyles);
}

/** The web's confirm dialog for a delete, as a native alert. */
export function confirmDelete(message: string, onConfirm: () => void) {
  Alert.alert('Delete?', message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ]);
}

function HeaderIcon({
  ios,
  android,
  label,
  onPress,
}: {
  ios: 'pencil' | 'trash' | 'xmark';
  android: 'edit' | 'delete' | 'close';
  label: string;
  onPress: () => void;
}) {
  const glass = useGlass();
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.headerIcon, pressed && styles.headerIconPressed]}>
      {({ pressed }) => (
        <Icon ios={ios} android={android} size={18} color={pressed ? palette.text : glass.muted} />
      )}
    </Pressable>
  );
}

function CardButton({
  label,
  tone,
  onPress,
  disabled,
}: {
  label: string;
  tone: 'primary' | 'ghost' | 'danger';
  onPress: () => void;
  disabled?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        styles[tone],
        pressed && styles[`${tone}Pressed`],
        disabled && styles.buttonDisabled,
      ]}>
      <Text
        style={[
          styles.buttonText,
          tone === 'primary' && styles.buttonTextPrimary,
          tone === 'danger' && styles.dangerText,
        ]}>
        {label}
      </Text>
    </Pressable>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  const glass = glassColors(palette);
  return StyleSheet.create({
    scrim: { flex: 1, backgroundColor: light ? 'rgba(15, 23, 42, 0.105)' : 'rgba(3, 7, 18, 0.35)' },
    safe: { flex: 1 },
    center: { flex: 1, justifyContent: 'center', paddingHorizontal: 14 },
    card: {
      maxHeight: '92%',
      borderRadius: 16,
      borderWidth: 1,
      borderColor: glass.border,
      overflow: 'hidden',
      boxShadow: '0 24px 44px rgba(15, 23, 42, 0.35)',
    },
    cardGlass: { backgroundColor: glass.surface },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingTop: 16,
      paddingBottom: 4,
    },
    title: { fontFamily: fonts.semibold, fontSize: 17, color: palette.text },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' },
    headerIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 8,
    },
    headerIconPressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.051)' : 'rgba(255, 255, 255, 0.06)',
    },
    body: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16, gap: 14 },
    heading: {
      fontFamily: fonts.semibold,
      fontSize: 17,
      lineHeight: 23,
      letterSpacing: -0.15,
      color: palette.text,
    },
    row: { flexDirection: 'row', gap: 14 },
    field: { flex: 1, minWidth: 0, gap: 6 },
    label: {
      fontFamily: fonts.semibold,
      fontSize: 11,
      letterSpacing: 0.55,
      textTransform: 'uppercase',
      color: glass.label,
    },
    labelDetails: { letterSpacing: 0.65 },
    value: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: palette.text },
    input: makeCardStyles(palette).input,
    textarea: { minHeight: 84, textAlignVertical: 'top' },
    error: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: light ? '#dc2626' : '#fca5a5',
    },
    actions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 18,
      paddingVertical: 14,
      borderTopWidth: 1,
      borderTopColor: light ? 'rgba(15, 23, 42, 0.119)' : 'rgba(255, 255, 255, 0.14)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.034)' : 'rgba(255, 255, 255, 0.04)',
    },
    actionsSplit: { justifyContent: 'space-between' },
    actionsEnd: { flexDirection: 'row', gap: 10 },
    button: {
      minHeight: 40,
      paddingHorizontal: 16,
      borderRadius: 10,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonText: { fontFamily: fonts.semibold, fontSize: 14, color: palette.text },
    buttonTextPrimary: { color: palette.onAction },
    buttonDisabled: { opacity: 0.6 },
    primary: { borderColor: 'transparent', backgroundColor: palette.action },
    primaryPressed: { backgroundColor: palette.actionPressed },
    ghost: {
      borderColor: light ? 'rgba(15, 23, 42, 0.17)' : 'rgba(255, 255, 255, 0.2)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.051)' : 'rgba(255, 255, 255, 0.06)',
    },
    ghostPressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
    },
    danger: { borderColor: 'rgba(248, 113, 113, 0.4)', backgroundColor: 'rgba(239, 68, 68, 0.12)' },
    dangerPressed: { backgroundColor: 'rgba(239, 68, 68, 0.22)' },
    dangerText: { color: light ? '#dc2626' : '#fca5a5' },
  });
};
