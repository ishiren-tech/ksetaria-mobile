import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Pressable } from '@/components/Pressable';
import { CategoryTile } from '@/components/reminders/ReminderCard';
import { Text } from '@/components/ui';
import { listItemEntering } from '@/lib/listAnimation';
import {
  REMINDER_STATUS_COLORS,
  ReminderStatusLabel,
  formatDueClock,
  formatDueCountdown,
  getReminderStatus,
} from '@/lib/reminders';
import type { Reminder } from '@/lib/types';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * One reminder as Reminders lists it, and as Calendar lists a day's
 * reminders: its category tile, the reminder with its time and countdown,
 * then its status dot.
 */

/** Without onPress it is shown but not opened (Calendar). */
export function ReminderRow({
  reminder,
  index,
  onPress,
}: {
  reminder: Reminder;
  /** Its place in the list, for the staggered entrance. */
  index: number;
  onPress?: () => void;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const status = getReminderStatus(reminder);
  const clock = formatDueClock(reminder.remindAt);
  const countdown = formatDueCountdown(reminder.remindAt);
  return (
    <Animated.View entering={listItemEntering(index)}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole="button"
        accessibilityLabel={[reminder.reminder, ReminderStatusLabel[status], clock, countdown.text]
          .filter(Boolean)
          .join(', ')}
        style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
        <CategoryTile category={reminder.category} size={20} />
        <View style={styles.cardBody}>
          <Text style={styles.title} numberOfLines={2}>
            {reminder.reminder}
          </Text>
          <Text style={styles.when} numberOfLines={1}>
            {clock || '—'}
            {countdown.text ? (
              <Text style={[styles.when, styles.countdown, countdown.past && styles.countdownPast]}>
                {`  ·  ${countdown.text}`}
              </Text>
            ) : null}
          </Text>
        </View>
        {/* Its status as a mark on the right; the name is in the label. */}
        <View
          style={[styles.dot, { backgroundColor: REMINDER_STATUS_COLORS[palette.name][status] }]}
        />
      </Pressable>
    </Animated.View>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    // A reminder: the Noir widget card, a line of its own, as Daily Logs'.
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
      backgroundColor: light ? 'rgba(241, 245, 249, 0.72)' : 'rgba(18, 18, 22, 0.72)',
    },
    cardPressed: {
      backgroundColor: light ? 'rgba(226, 232, 240, 0.85)' : 'rgba(32, 33, 41, 0.82)',
    },
    cardBody: { flex: 1, minWidth: 0, gap: 3 },
    title: { fontFamily: fonts.medium, fontSize: 14.5, lineHeight: 20, color: palette.text },
    // The time and its countdown in one size and face, the countdown dimmer.
    when: {
      fontFamily: fonts.medium,
      fontSize: 12.5,
      lineHeight: 17,
      color: light ? 'rgba(51, 65, 85, 0.85)' : 'rgba(226, 232, 240, 0.85)',
    },
    countdown: { color: light ? 'rgba(71, 85, 105, 0.95)' : 'rgba(148, 163, 184, 0.95)' },
    countdownPast: { color: 'rgba(248, 113, 113, 0.85)' },
    dot: { width: 11, height: 11, borderRadius: 6 },
  });
};
