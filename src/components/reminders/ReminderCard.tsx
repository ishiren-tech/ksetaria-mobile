import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import {
  CardHeading,
  CardRow,
  CardTextInput,
  EMPTY_DISPLAY,
  FormField,
  GlassCardFooter,
  GlassCardFrame,
  GlassFormPage,
  ReadField,
  confirmDelete,
} from '@/components/app/GlassCard';
import { SelectField } from '@/components/app/HeaderControls';
import { DateField } from '@/components/DateField';
import { Icon, Text } from '@/components/ui';
import { reminderDeliveryNote } from '@/lib/reminderAlarms';
import {
  REMINDER_CATEGORY_ICON,
  REMINDER_CATEGORY_OPTIONS,
  REMINDER_CHANNEL_OPTIONS,
  REMINDER_REPEAT_OPTIONS,
  REMIND_AT_MINUTES,
  ReminderCategoryLabel,
  ReminderChannelLabel,
  ReminderRepeatLabel,
  ReminderStatusLabel,
  createInitialReminderValues,
  formatDateTimeDMY12h,
  getReminderStatus,
  reminderCategoryTone,
  reminderValuesFromReminder,
  validateReminderForm,
  type ReminderFormValues,
} from '@/lib/reminders';
import { ReminderChannel, type Reminder } from '@/lib/types';
import { useThemedStyles } from '@/lib/themeContext';
import { usePlanningDates } from '@/lib/planningLimit';
import { fonts, type Palette } from '@/theme';

/*
 * ksetaria-web's ReminderCard: "Reminder Details" (a tapped row, with Edit
 * and Delete), "Add Reminder" (the header's +) and "Edit Reminder".
 */

export type ReminderCardMode = 'view' | 'add' | 'edit';

type CardProps = {
  mode: ReminderCardMode;
  visible: boolean;
  reminder?: Reminder | null;
  onClose: () => void;
  /** add and edit: resolves once saved; a rejection keeps the card open. */
  onSubmit?: (values: ReminderFormValues) => Promise<void>;
  onEdit?: () => void;
  onDelete?: () => void;
};

const HOUR_OPTIONS = Array.from({ length: 12 }, (_, index) => ({
  value: index + 1,
  label: String(index + 1).padStart(2, '0'),
}));
const MINUTE_OPTIONS = REMIND_AT_MINUTES.map((minute) => ({
  value: minute,
  label: String(minute).padStart(2, '0'),
}));
const PERIOD_OPTIONS = [
  { value: 'AM' as const, label: 'AM' },
  { value: 'PM' as const, label: 'PM' },
];

export function ReminderCard(props: CardProps) {
  const { mode, visible, reminder, onClose } = props;
  if (mode === 'view' && !reminder) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {mode === 'view' && reminder ? (
        <DetailsCard {...props} reminder={reminder} />
      ) : (
        <FormCard {...props} />
      )}
    </Modal>
  );
}

/** The category's icon in its tinted tile, as the web's details header shows it. */
function CategoryTile({ category, size }: { category: number; size: number }) {
  const styles = useThemedStyles(makeStyles);
  const icon = REMINDER_CATEGORY_ICON[category] ?? REMINDER_CATEGORY_ICON[1];
  const tone = reminderCategoryTone(category);
  return (
    <View
      style={[
        styles.tile,
        { width: size + 14, height: size + 14, backgroundColor: tone.background },
      ]}
      accessibilityRole="image"
      accessibilityLabel={ReminderCategoryLabel[category] ?? 'Category'}>
      <Icon ios={icon.ios} android={icon.android} size={size} color={tone.color} />
    </View>
  );
}

function DetailsCard({ reminder, onClose, onEdit, onDelete }: CardProps & { reminder: Reminder }) {
  const show = (value: string) => value || EMPTY_DISPLAY;
  return (
    <GlassCardFrame
      title="Reminder Details"
      leading={<CategoryTile category={reminder.category} size={22} />}
      onClose={onClose}
      onEdit={onEdit}
      editLabel="Edit Reminder"
      onDelete={onDelete}>
      <CardHeading>{show(reminder.reminder)}</CardHeading>
      <CardRow>
        <ReadField label="Due time">
          {show(formatDateTimeDMY12h(reminder.dueTime) || reminder.dueTime)}
        </ReadField>
        <ReadField label="Remind at">
          {show(formatDateTimeDMY12h(reminder.remindAt) || reminder.remindAt)}
        </ReadField>
      </CardRow>
      <CardRow>
        <ReadField label="Remind From">{show(ReminderChannelLabel[reminder.channel])}</ReadField>
        <ReadField label="Status">
          {show(ReminderStatusLabel[getReminderStatus(reminder)])}
        </ReadField>
      </CardRow>
      <ReadField label="Repeat">{show(ReminderRepeatLabel[reminder.repeat])}</ReadField>
      <ReadField label="Remarks">{show(reminder.notes?.trim())}</ReadField>
    </GlassCardFrame>
  );
}

function FormCard({ mode, reminder, onClose, onSubmit, onDelete }: CardProps) {
  const styles = useThemedStyles(makeStyles);
  const isEdit = mode === 'edit';
  const planning = usePlanningDates();
  const [values, setValues] = useState<ReminderFormValues>(() =>
    reminder && isEdit ? reminderValuesFromReminder(reminder) : createInitialReminderValues()
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function update<K extends keyof ReminderFormValues>(key: K, value: ReminderFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setError('');
  }

  /** Remind at is set from a date and a 12-hour time in ten-minute steps. */
  function updateRemindAt(patch: {
    date?: Date;
    hour?: number;
    minute?: number;
    period?: 'AM' | 'PM';
  }) {
    const current = values.remindAt;
    const hour12 = patch.hour ?? (current.getHours() % 12 || 12);
    const period = patch.period ?? (current.getHours() >= 12 ? 'PM' : 'AM');
    const hour24 =
      period === 'PM' ? (hour12 === 12 ? 12 : hour12 + 12) : hour12 === 12 ? 0 : hour12;
    const day = patch.date ?? current;
    update(
      'remindAt',
      new Date(
        day.getFullYear(),
        day.getMonth(),
        day.getDate(),
        hour24,
        patch.minute ?? current.getMinutes()
      )
    );
  }

  async function submit() {
    const problem = validateReminderForm(values, !isEdit);
    if (problem) return setError(problem);
    setSaving(true);
    try {
      await onSubmit?.(values);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the reminder.');
      setSaving(false);
    }
  }

  const deliveryNote = reminderDeliveryNote();
  const remindHour = values.remindAt.getHours() % 12 || 12;
  const remindPeriod = values.remindAt.getHours() >= 12 ? 'PM' : 'AM';

  return (
    <GlassFormPage
      label={isEdit ? 'Edit Reminder' : 'Add Reminder'}
      onClose={onClose}
      error={error}
      footer={
        <GlassCardFooter
          onSubmit={submit}
          onCancel={onClose}
          onDelete={isEdit ? onDelete : undefined}
          disabled={saving}
        />
      }>
      <FormField label="Reminder">
        <CardTextInput
          value={values.reminder}
          onChangeText={(text) => update('reminder', text)}
          placeholder="What do you want to be reminded about?"
          editable={!saving}
        />
      </FormField>

      <FormField label="Category">
        <SelectField
          variant="card"
          value={values.category}
          options={REMINDER_CATEGORY_OPTIONS}
          onChange={(next) => update('category', next)}
          accessibilityLabel="Reminder category"
          placeholder="Select category"
        />
      </FormField>

      <FormField label="Due time">
        <DateField
          mode="datetime"
          value={values.dueTime}
          {...planning}
          onChange={(date) => update('dueTime', date)}
        />
      </FormField>

      <FormField label="Remind at">
        <View style={styles.remindAt}>
          <DateField
            value={values.remindAt}
            {...planning}
            onChange={(date) => updateRemindAt({ date })}
          />
          <View style={styles.remindAtTime}>
            <SelectField
              style={styles.flex}
              variant="card"
              value={remindHour}
              options={HOUR_OPTIONS}
              onChange={(hour) => updateRemindAt({ hour })}
              accessibilityLabel="Remind at hour"
            />
            <SelectField
              style={styles.flex}
              variant="card"
              value={values.remindAt.getMinutes()}
              options={MINUTE_OPTIONS}
              onChange={(minute) => updateRemindAt({ minute })}
              accessibilityLabel="Remind at minute"
            />
            <SelectField
              style={styles.flex}
              variant="card"
              value={remindPeriod}
              options={PERIOD_OPTIONS}
              onChange={(period) => updateRemindAt({ period })}
              accessibilityLabel="Remind at AM or PM"
            />
          </View>
        </View>
      </FormField>

      <CardRow>
        <FormField label="Remind From">
          <SelectField
            variant="card"
            value={values.channel}
            options={REMINDER_CHANNEL_OPTIONS}
            onChange={(next) => update('channel', next)}
            accessibilityLabel="Remind from"
            placeholder="Select remind from"
          />
        </FormField>
        <FormField label="Repeat">
          <SelectField
            variant="card"
            value={values.repeat}
            options={REMINDER_REPEAT_OPTIONS}
            onChange={(next) => update('repeat', next)}
            accessibilityLabel="Reminder repeat"
            placeholder="Select repeat"
          />
        </FormField>
      </CardRow>

      {deliveryNote && values.channel === ReminderChannel.InApp ? (
        <Text style={styles.note}>{deliveryNote}</Text>
      ) : null}

      <FormField label="Remarks" grow>
        <CardTextInput
          value={values.notes}
          onChangeText={(text) => update('notes', text)}
          placeholder="Any details?"
          multiline
          editable={!saving}
        />
      </FormField>
    </GlassFormPage>
  );
}

/** Asks before a reminder is deleted. */
export function confirmDeleteReminder(reminder: Reminder, onConfirm: () => void) {
  confirmDelete({ kind: 'Reminder', name: reminder.reminder }, onConfirm);
}

export { CategoryTile };

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    flex: { flex: 1 },
    tile: {
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
    },
    note: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: light ? '#64748b' : '#94a3b8',
    },
    remindAt: { gap: 8 },
    remindAtTime: { flexDirection: 'row', gap: 8 },
  });
};
