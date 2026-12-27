import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Pressable } from '@/components/Pressable';
import { CATEGORY_ICON } from '@/components/dailyLogs/categoryIcons';
import { Icon, Text } from '@/components/ui';
import { PriorityLabel, StatusLabel } from '@/lib/dailyLogs';
import { listItemEntering } from '@/lib/listAnimation';
import type { DailyLog } from '@/lib/types';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * One daily log as Daily Logs lists it, and as Calendar lists a day's tasks:
 * its category icon, the task, then its priority flag and status dot.
 */

/** A tone for each priority, from calm to urgent (Blanc's --priority-*-color in light). */
const PRIORITY_COLOR: Record<'dark' | 'light', Record<number, string>> = {
  dark: { 1: '#4ade80', 2: '#facc15', 3: '#fb923c', 4: '#f87171' },
  light: { 1: '#16a34a', 2: '#2563eb', 3: '#d97706', 4: '#dc2626' },
};

/**
 * While a log is dragged (Daily Logs): the log itself is hidden, as the others
 * slide over its place, the logs of another date under the finger light up,
 * and the lifted copy is raised and lighter.
 */
export type DailyLogRowAppearance = 'dragging' | 'target' | 'ghost';

/** Without onPress it is shown but not opened (deleted logs, Calendar). */
export function DailyLogRow({
  log,
  index,
  appearance,
  onPress,
}: {
  log: DailyLog;
  /** Its place in the list, for the staggered entrance. */
  index: number;
  appearance?: DailyLogRowAppearance;
  onPress?: () => void;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const icon = CATEGORY_ICON[log.category];
  const priority = Number(log.priority) > 0 ? Number(log.priority) : 0;
  return (
    <Animated.View
      entering={appearance === 'ghost' ? undefined : listItemEntering(index)}
      style={appearance === 'dragging' && styles.dragging}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole="button"
        accessibilityLabel={[
          log.task,
          StatusLabel[log.status],
          priority ? `${PriorityLabel[priority]} priority` : null,
        ]
          .filter(Boolean)
          .join(', ')}
        style={({ pressed }) => [
          styles.card,
          pressed && styles.cardPressed,
          appearance && appearance !== 'dragging' && styles[appearance],
        ]}>
        <View style={styles.categoryIcon}>
          <Icon ios={icon.ios} android={icon.android} size={20} color={icon.color} />
        </View>
        <Text style={styles.taskText} numberOfLines={1}>
          {log.task}
        </Text>
        {/* Priority, then status, as marks on the right; their names are in the label. */}
        <View style={styles.marks}>
          <View style={styles.flagSlot}>
            {priority ? (
              <Icon
                ios="flag.fill"
                android="flag"
                size={14}
                color={PRIORITY_COLOR[palette.name][priority]}
              />
            ) : null}
          </View>
          <View style={[styles.dot, { backgroundColor: palette.status[log.status] }]} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    // A log: the Noir widget card, a line of its own.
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
    // The web's drag states (themes/noir/dailyLog-table.css).
    dragging: { opacity: 0 },
    target: {
      backgroundColor: 'rgba(44, 46, 56, 0.86)',
      borderColor: light ? 'rgba(15, 23, 42, 0.187)' : 'rgba(255, 255, 255, 0.22)',
    },
    ghost: {
      backgroundColor: light ? '#eef2ff' : '#393f47',
      borderColor: light ? 'rgba(15, 23, 42, 0.17)' : 'rgba(255, 255, 255, 0.2)',
    },
    // The category's icon alone, in its colour, with no tile behind it.
    categoryIcon: {
      width: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    taskText: {
      flex: 1,
      minWidth: 0,
      fontFamily: fonts.medium,
      fontSize: 14.5,
      lineHeight: 20,
      color: palette.text,
    },
    // A fixed slot for each, so the marks line up down the list.
    marks: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    dot: { width: 11, height: 11, borderRadius: 6 },
    flagSlot: { width: 14, alignItems: 'center' },
  });
};
