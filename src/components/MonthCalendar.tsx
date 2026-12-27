import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { SelectField } from '@/components/app/HeaderControls';
import { Icon, Text } from '@/components/ui';
import {
  buildDayAccessibilityLabel,
  buildMonthGrid,
  CALENDAR_WEEKDAY_LABELS,
} from '@/lib/calendar';
import { toDateKey } from '@/lib/dailyLogs';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import { fonts, type Palette } from '@/theme';

const MONTH_NAMES = Array.from({ length: 12 }, (_, index) =>
  new Date(2000, index, 1).toLocaleDateString('en-US', { month: 'long' })
);
const NO_CUSTOM_HOLIDAYS = new Set<string>();

/**
 * A month to pick a day from, with lists for the month and year. It stands in
 * for iOS's inline calendar, whose year wheel turns on past any limit: here
 * only the months and years between the two dates are listed. Picking a day
 * keeps the value's time.
 */
export function MonthCalendar({
  value,
  minimumDate,
  maximumDate,
  onChange,
}: {
  value: Date;
  minimumDate: Date;
  maximumDate: Date;
  onChange: (date: Date) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  // Months are counted from year 0, so that they compare and step across years.
  const first = monthIndex(minimumDate);
  const last = monthIndex(maximumDate);
  const [shown, setShown] = useState(() => monthIndex(value));
  const year = Math.floor(shown / 12);
  const month = shown % 12;
  const selectedKey = toDateKey(value);
  const firstKey = toDateKey(minimumDate);
  const lastKey = toDateKey(maximumDate);

  function show(index: number) {
    setShown(Math.min(last, Math.max(first, index)));
  }

  const firstYear = minimumDate.getFullYear();
  const years = Array.from({ length: maximumDate.getFullYear() - firstYear + 1 }, (_, index) => ({
    value: firstYear + index,
    label: String(firstYear + index),
  }));
  const months = MONTH_NAMES.map((label, index) => ({ value: index, label })).filter(
    (option) => year * 12 + option.value >= first && year * 12 + option.value <= last
  );

  function pick(date: Date) {
    onChange(
      new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
        value.getHours(),
        value.getMinutes()
      )
    );
  }

  return (
    <View style={styles.calendar}>
      <View style={styles.header}>
        <SelectField
          style={styles.month}
          value={month}
          options={months}
          onChange={(next) => show(year * 12 + next)}
          accessibilityLabel="Month"
        />
        <SelectField
          style={styles.year}
          value={year}
          options={years}
          onChange={(next) => show(next * 12 + month)}
          accessibilityLabel="Year"
        />
        <Arrow direction="left" disabled={shown <= first} onPress={() => show(shown - 1)} />
        <Arrow direction="right" disabled={shown >= last} onPress={() => show(shown + 1)} />
      </View>

      <View style={styles.week}>
        {CALENDAR_WEEKDAY_LABELS.map((label) => (
          <Text key={label} style={styles.weekday}>
            {label}
          </Text>
        ))}
      </View>
      {buildMonthGrid(year, month, new Date(), {}, NO_CUSTOM_HOLIDAYS).map((week) => (
        <View key={week[0].dateKey} style={styles.week}>
          {week.map((cell) => {
            if (!cell.isCurrentMonth) return <View key={cell.dateKey} style={styles.day} />;
            const selected = cell.dateKey === selectedKey;
            const disabled = cell.dateKey < firstKey || cell.dateKey > lastKey;
            return (
              <Pressable
                key={cell.dateKey}
                onPress={() => pick(cell.date)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityLabel={buildDayAccessibilityLabel(cell)}
                accessibilityState={{ selected, disabled }}
                style={styles.day}>
                {({ pressed }) => (
                  <View
                    style={[
                      styles.disc,
                      pressed && styles.discPressed,
                      selected && styles.discSelected,
                    ]}>
                    <Text
                      style={[
                        styles.dayText,
                        cell.isToday && styles.dayToday,
                        disabled && styles.dayDisabled,
                        selected && styles.daySelected,
                      ]}>
                      {cell.day}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function monthIndex(date: Date) {
  return date.getFullYear() * 12 + date.getMonth();
}

function Arrow({
  direction,
  disabled,
  onPress,
}: {
  direction: 'left' | 'right';
  disabled: boolean;
  onPress: () => void;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const left = direction === 'left';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={left ? 'Previous month' : 'Next month'}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.arrow, (pressed || disabled) && styles.arrowDimmed]}>
      <Icon
        ios={left ? 'chevron.left' : 'chevron.right'}
        android={left ? 'chevron_left' : 'chevron_right'}
        size={17}
        color={palette.accentText}
      />
    </Pressable>
  );
}

const makeStyles = (palette: Palette) =>
  StyleSheet.create({
    calendar: { gap: 2 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
    month: { flex: 1.35 },
    year: { flex: 1 },
    arrow: { width: 34, height: 40, alignItems: 'center', justifyContent: 'center' },
    arrowDimmed: { opacity: 0.35 },
    week: { flexDirection: 'row' },
    weekday: {
      flex: 1,
      textAlign: 'center',
      fontFamily: fonts.medium,
      fontSize: 12,
      color: palette.textMuted,
      marginBottom: 2,
    },
    day: { flex: 1, height: 42, alignItems: 'center', justifyContent: 'center' },
    disc: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: 'center',
      justifyContent: 'center',
    },
    discPressed: { backgroundColor: 'rgba(139, 92, 246, 0.25)' },
    discSelected: { backgroundColor: palette.accent },
    dayText: { fontFamily: fonts.regular, fontSize: 17, color: palette.text },
    dayToday: { fontFamily: fonts.semibold, color: palette.accentText },
    dayDisabled: { opacity: 0.3 },
    daySelected: { fontFamily: fonts.semibold, color: '#ffffff' },
  });
