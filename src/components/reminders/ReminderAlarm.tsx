import { BlurView } from 'expo-blur';
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, Text, Vibration, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Pressable } from '@/components/Pressable';
import { useSignedInUser } from '@/auth/AuthProvider';
import { FamiliarStage } from '@/components/familiar/FamiliarStage';
import { Icon } from '@/components/ui';
import { hasFamiliarAccess } from '@/lib/familiar';
import { QURINOA_EXPRESSION } from '@/lib/familiars/qurinoa';
import {
  REMINDER_ALARM_CLOSE_LABEL,
  REMINDER_ALARM_SNOOZE_LABEL,
  REMINDER_ALARM_SNOOZE_MINUTES,
  useReminderAlarms,
} from '@/lib/reminderAlarms';
import { parseReminderTime } from '@/lib/reminders';
import { useThemedStyles } from '@/lib/themeContext';
import { fonts, type Palette } from '@/theme';

/*
 * The reminder alarm, inside the app: the whole screen, the time, the familiar
 * smiling in a pulsing glow, the reminder's title, its time and notes, and two
 * buttons, Snooze (10 minutes) and Close. It comes up when a reminder's alarm
 * rings while the app is open, or when a due reminder had no alarm. With the
 * app closed the system alarm rings instead (lib/reminderAlarms).
 */

/** Buzz, pause, buzz, rest; repeated while it shows. */
const VIBRATION = [0, 600, 250, 600, 1400];

const pad = (value: number) => String(value).padStart(2, '0');
const clock = (date: Date) =>
  `${date.getHours() % 12 || 12}:${pad(date.getMinutes())} ${date.getHours() >= 12 ? 'PM' : 'AM'}`;
const dayLine = (date: Date) =>
  date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

export function ReminderAlarmGate() {
  const { active, close, snooze } = useReminderAlarms();
  return (
    <Modal
      visible={Boolean(active)}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={snooze}>
      {active ? (
        <AlarmScreen
          key={`${active.alarmId ?? ''}${active.remindAt}${active.title}`}
          title={active.title}
          notes={active.reminder?.notes ?? ''}
          remindAt={active.remindAt}
          onClose={close}
          onSnooze={snooze}
        />
      ) : null}
    </Modal>
  );
}

function AlarmScreen({
  title,
  notes,
  remindAt,
  onClose,
  onSnooze,
}: {
  title: string;
  notes: string;
  remindAt: string;
  onClose: () => void;
  onSnooze: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const { user } = useSignedInUser();
  const withFamiliar = hasFamiliarAccess(user.subscription);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 15_000);
    Vibration.vibrate(VIBRATION, true);
    return () => {
      clearInterval(tick);
      Vibration.cancel();
    };
  }, []);

  // A glow that swells out from behind her, like a ringing bell.
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    pulse.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1));
  }, [pulse, reduceMotion]);
  const ring = useAnimatedStyle(() => ({
    opacity: 0.55 * (1 - pulse.get()),
    transform: [{ scale: 0.8 + pulse.get() * 0.55 }],
  }));

  const due = parseReminderTime(remindAt);
  const note = notes.trim();

  return (
    <View style={styles.screen}>
      <BlurView style={StyleSheet.absoluteFill} intensity={60} tint="dark" />
      <View style={[StyleSheet.absoluteFill, styles.night]} pointerEvents="none" />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <Text style={styles.clock}>{clock(now)}</Text>
          <Text style={styles.day}>{dayLine(now)}</Text>
        </View>

        <View style={styles.stage}>
          <Animated.View style={[styles.ring, ring]} pointerEvents="none" />
          <View style={styles.glow} pointerEvents="none" />
          {withFamiliar ? (
            <View style={styles.familiar}>
              <FamiliarStage expression={QURINOA_EXPRESSION.SMILE} />
            </View>
          ) : (
            <Icon ios="bell.and.waves.left.and.right" android="notifications_active" size={88} />
          )}
        </View>

        <View style={styles.message}>
          <Text style={styles.title} numberOfLines={3} accessibilityRole="header">
            {title}
          </Text>
          <View style={styles.kicker}>
            <Icon ios="bell.fill" android="notifications" size={14} color="#cbd5e1" />
            <Text style={styles.kickerText}>Reminder{due ? ` · ${clock(due)}` : ''}</Text>
          </View>
          {note ? (
            <Text style={styles.notes} numberOfLines={3}>
              {note}
            </Text>
          ) : null}
        </View>

        <View style={styles.actions}>
          <Pressable
            onPress={onSnooze}
            accessibilityRole="button"
            accessibilityLabel={`Snooze for ${REMINDER_ALARM_SNOOZE_MINUTES} minutes`}
            style={({ pressed }) => [styles.button, styles.snooze, pressed && styles.pressed]}>
            <Icon ios="zzz" android="snooze" size={20} color="#e2e8f0" />
            <Text style={styles.snoozeText}>{REMINDER_ALARM_SNOOZE_LABEL}</Text>
          </Pressable>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close reminder"
            style={({ pressed }) => [styles.button, styles.close, pressed && styles.pressed]}>
            <Icon ios="xmark" android="close" size={20} color="#ffffff" />
            <Text style={styles.closeText}>{REMINDER_ALARM_CLOSE_LABEL}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const STAGE = 250;

// A night screen in both themes, like an alarm clock in the dark.
const makeStyles = (_palette: Palette) =>
  StyleSheet.create({
    screen: { flex: 1 },
    night: {
      experimental_backgroundImage:
        'linear-gradient(180deg, rgba(12, 13, 16, 0.86) 0%, rgba(38, 41, 48, 0.8) 55%, rgba(10, 11, 14, 0.94) 100%)',
    },
    safe: { flex: 1, paddingHorizontal: 24 },

    top: { alignItems: 'center', paddingTop: 18 },
    clock: {
      fontFamily: fonts.bold,
      fontSize: 64,
      lineHeight: 72,
      letterSpacing: -1,
      color: '#ffffff',
    },
    day: { fontFamily: fonts.medium, fontSize: 16, color: 'rgba(226, 232, 240, 0.75)' },

    stage: {
      flex: 1,
      minHeight: STAGE,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ring: {
      position: 'absolute',
      width: STAGE,
      height: STAGE,
      borderRadius: STAGE / 2,
      borderWidth: 3,
      borderColor: 'rgba(226, 232, 240, 0.85)',
      boxShadow: '0 0 30px rgba(203, 213, 225, 0.55)',
    },
    glow: {
      position: 'absolute',
      width: STAGE * 1.1,
      height: STAGE * 1.1,
      borderRadius: STAGE,
      experimental_backgroundImage:
        'radial-gradient(circle, rgba(203, 213, 225, 0.32) 0%, rgba(148, 163, 184, 0.12) 45%, rgba(148, 163, 184, 0) 70%)',
    },
    familiar: { width: STAGE, height: STAGE },

    message: { alignItems: 'center', gap: 8, paddingBottom: 28 },
    kicker: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 4,
      paddingHorizontal: 12,
      borderRadius: 999,
      backgroundColor: 'rgba(148, 163, 184, 0.18)',
      boxShadow: 'inset 0 0 0 1px rgba(203, 213, 225, 0.35)',
    },
    kickerText: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: '#e2e8f0',
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 30,
      lineHeight: 36,
      textAlign: 'center',
      color: '#ffffff',
    },
    notes: {
      fontFamily: fonts.regular,
      fontSize: 15.5,
      lineHeight: 22,
      textAlign: 'center',
      color: 'rgba(226, 232, 240, 0.78)',
    },

    actions: { flexDirection: 'row', gap: 14, paddingBottom: 16 },
    button: {
      flex: 1,
      minHeight: 64,
      borderRadius: 32,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
    pressed: { transform: [{ scale: 0.96 }], opacity: 0.88 },
    snooze: {
      backgroundColor: 'rgba(255, 255, 255, 0.1)',
      boxShadow: 'inset 0 0 0 1px rgba(203, 213, 225, 0.4)',
    },
    snoozeText: { fontFamily: fonts.semibold, fontSize: 18, color: '#e2e8f0' },
    close: {
      experimental_backgroundImage: 'linear-gradient(135deg, #64748b, #475569)',
      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
    },
    closeText: { fontFamily: fonts.semibold, fontSize: 18, color: '#ffffff' },
  });
