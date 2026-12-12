import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Icon, Text, TextField } from '@/components/ui';
import { fonts, radius, space, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

type Mode = 'date' | 'datetime' | 'time';

function formatValue(value: Date, mode: Mode) {
  if (mode === 'time')
    return value.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const date = value.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  if (mode === 'date') return date;
  const time = value.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return `${date}, ${time}`;
}

/**
 * A date (or date and time) picker: the native compact picker on iOS, the
 * system dialogs on Android, and a plain text field on web.
 */
export function DateField({
  value,
  onChange,
  mode = 'date',
  webPlaceholder,
  webValue,
  onWebChange,
}: {
  value: Date;
  onChange: (date: Date) => void;
  mode?: Mode;
  /** Web only: the field is typed, in the API's own format. */
  webPlaceholder?: string;
  webValue?: string;
  onWebChange?: (text: string) => void;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  if (Platform.OS === 'web') {
    return (
      <TextField
        value={webValue}
        onChangeText={onWebChange}
        placeholder={webPlaceholder}
        autoCapitalize="none"
      />
    );
  }

  if (Platform.OS === 'ios') {
    return (
      <View style={styles.iosRow}>
        <DateTimePicker
          value={value}
          mode={mode}
          display="compact"
          themeVariant="dark"
          accentColor={palette.accent}
          onValueChange={(_, selected) => onChange(selected)}
        />
      </View>
    );
  }

  function openAndroid() {
    DateTimePickerAndroid.open({
      value,
      mode: mode === 'time' ? 'time' : 'date',
      // Fires only when a date is set; a dismissed dialog changes nothing.
      onValueChange: (_, selectedDate) => {
        if (mode !== 'datetime') return onChange(selectedDate);
        DateTimePickerAndroid.open({
          value: selectedDate,
          mode: 'time',
          onValueChange: (__, selectedTime) => onChange(selectedTime),
        });
      },
    });
  }

  return (
    <Pressable onPress={openAndroid} accessibilityRole="button" style={styles.androidButton}>
      <Icon ios="calendar" android="calendar_month" size={18} color={palette.textMuted} />
      <Text style={styles.androidLabel}>{formatValue(value, mode)}</Text>
    </Pressable>
  );
}

const makeStyles = (palette: Palette) => {
  return StyleSheet.create({
    iosRow: { flexDirection: 'row', alignItems: 'center' },
    androidButton: {
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.field,
      paddingHorizontal: space.md,
    },
    androidLabel: { fontFamily: fonts.regular, fontSize: 16 },
  });
};
