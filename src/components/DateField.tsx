import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { glassColors } from '@/components/app/GlassCard';
import { Icon, Text, TextField } from '@/components/ui';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

type Mode = 'date' | 'datetime' | 'time';

function formatValue(value: Date, mode: Mode) {
  const time = value.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (mode === 'time') return time;
  // Day first, as the app writes dates elsewhere ("14 Dec 2026").
  const date = value.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return mode === 'date' ? date : `${date}, ${time}`;
}

/**
 * A date (or date and time) picker, drawn as one of the form's fields: a
 * calendar icon and the value. On iOS it opens a panel with the inline
 * calendar (a wheel for a time alone), on Android the system dialogs, and on
 * web it is a plain text field.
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
  const [open, setOpen] = useState(false);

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

  const label = formatValue(value, mode);
  return (
    <>
      <Pressable
        onPress={Platform.OS === 'ios' ? () => setOpen(true) : openAndroid}
        accessibilityRole="button"
        accessibilityLabel={`Change ${mode === 'time' ? 'time' : 'date'}: ${label}`}
        style={({ pressed }) => [styles.field, pressed && styles.fieldPressed]}>
        <Icon
          ios={mode === 'time' ? 'clock' : 'calendar'}
          android={mode === 'time' ? 'schedule' : 'calendar_month'}
          size={16}
          color={palette.accentText}
        />
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>

      {Platform.OS === 'ios' ? (
        <Modal
          visible={open}
          transparent
          animationType="fade"
          onRequestClose={() => setOpen(false)}>
          <Pressable
            style={styles.backdrop}
            onPress={() => setOpen(false)}
            accessibilityLabel="Close"
          />
          <View style={styles.center} pointerEvents="box-none">
            <View style={styles.panel}>
              <DateTimePicker
                value={value}
                mode={mode}
                display={mode === 'time' ? 'spinner' : 'inline'}
                themeVariant={palette.name}
                accentColor={palette.accent}
                onValueChange={(_, selected) => onChange(selected)}
              />
              <Pressable
                onPress={() => setOpen(false)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.done, pressed && styles.donePressed]}>
                <Text style={styles.doneText}>Done</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const makeStyles = (palette: Palette) => {
  const glass = glassColors(palette);
  const light = palette.name === 'light';
  return StyleSheet.create({
    field: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: glass.fieldBorder,
      backgroundColor: glass.field,
      paddingHorizontal: 12,
    },
    fieldPressed: { borderColor: 'rgba(139, 92, 246, 0.55)' },
    label: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 15, color: palette.text },
    backdrop: {
      position: 'absolute',
      inset: 0,
      backgroundColor: light ? 'rgba(15, 23, 42, 0.25)' : 'rgba(0, 0, 0, 0.55)',
    },
    center: { flex: 1, justifyContent: 'center', paddingHorizontal: 16 },
    panel: {
      borderRadius: 18,
      borderWidth: 1,
      borderColor: glass.border,
      backgroundColor: light ? '#ffffff' : '#1f232a',
      padding: 12,
      gap: 8,
      boxShadow: '0 12px 32px rgba(0, 0, 0, 0.45)',
    },
    done: {
      alignSelf: 'flex-end',
      minHeight: 40,
      paddingHorizontal: 20,
      borderRadius: 10,
      justifyContent: 'center',
      backgroundColor: palette.action,
    },
    donePressed: { backgroundColor: palette.actionPressed },
    doneText: { fontFamily: fonts.semibold, fontSize: 15, color: palette.onAction },
  });
};
