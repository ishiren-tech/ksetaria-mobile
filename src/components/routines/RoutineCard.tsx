import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import {
  CardHeading,
  CardRow,
  CardTextInput,
  EMPTY_DISPLAY,
  FormField,
  GlassCardFooter,
  GlassCardFrame,
  ReadField,
  confirmDelete,
  glassColors,
} from '@/components/app/GlassCard';
import { SelectField, type SelectOption } from '@/components/app/HeaderControls';
import { DateField } from '@/components/DateField';
import { Text } from '@/components/ui';
import { CategoryLabel } from '@/lib/dailyLogs';
import { REMIND_AT_MINUTES } from '@/lib/reminders';
import {
  DAY_OF_WEEK_OPTIONS,
  MONTH_OPTIONS,
  ROUTINE_DESCRIPTION_MAX_LENGTH,
  ROUTINE_COLUMNS,
  ROUTINE_NAME_MAX_LENGTH,
  ROUTINE_SHORT_MONTH_HINT,
  RoutineType,
  buildClockFromParts,
  clockToDate,
  createInitialRoutineValues,
  dayOfMonthOptions,
  daysInMonth,
  describeRoutineRemind,
  formatRoutineSchedule,
  getRoutineColumn,
  parseClockParts,
  routineTaskHint,
  routineValuesFromRoutine,
  toClock,
  validateRoutineForm,
  type ClockParts,
  type Routine,
  type RoutineFormValues,
  type RoutineTypeValue,
} from '@/lib/routines';
import { DAILY_LOG_CATEGORIES, type DailyLogCategory } from '@/lib/types';
import { fonts, type Palette } from '@/theme';
import { useThemedStyles } from '@/lib/themeContext';

/*
 * ksetaria-web's RoutineCard: a routine's details (Edit and Delete in the
 * header), and the add and edit forms. A routine is a pattern, so the form
 * asks for its day (weekly, monthly, yearly) and time, not a date; its
 * reminder and task are switched on below.
 */

export type RoutineCardMode = 'view' | 'add' | 'edit';

type Props = {
  mode: RoutineCardMode;
  visible: boolean;
  routine: Routine | null;
  /** The column whose "+" opened the add form. */
  type: RoutineTypeValue;
  onClose: () => void;
  onEdit: () => void;
  /** Resolves once saved; a rejection's message shows on the card. */
  onSubmit: (values: RoutineFormValues) => Promise<void>;
  onDelete: (routine: Routine) => Promise<void>;
};

const NO_HEADING = <View />;

const HOUR_OPTIONS = Array.from({ length: 12 }, (_, index) => ({
  value: index + 1,
  label: String(index + 1).padStart(2, '0'),
}));
const MINUTE_OPTIONS = REMIND_AT_MINUTES.map((minute) => ({
  value: minute,
  label: String(minute).padStart(2, '0'),
}));
const PERIOD_OPTIONS: SelectOption<'AM' | 'PM'>[] = [
  { value: 'AM', label: 'AM' },
  { value: 'PM', label: 'PM' },
];
const CATEGORY_OPTIONS: SelectOption<DailyLogCategory>[] = DAILY_LOG_CATEGORIES.map((value) => ({
  value,
  label: CategoryLabel[value],
}));
/** The page has one "+" now, so a new routine picks its cadence here. */
const REPEAT_OPTIONS: SelectOption<RoutineTypeValue>[] = ROUTINE_COLUMNS.map(({ type, label }) => ({
  value: type,
  label,
}));

export function RoutineCard(props: Props) {
  const { mode, visible, routine, onClose } = props;
  if (mode !== 'add' && !routine) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {mode === 'view' && routine ? (
        <ViewCard {...props} routine={routine} />
      ) : (
        <FormCard key={`${mode}:${routine?.id ?? props.type}`} {...props} />
      )}
    </Modal>
  );
}

/** Deleting a routine with a reminder says the reminder goes too. */
export function askToDeleteRoutine(routine: Routine, onConfirm: () => void) {
  confirmDelete(
    routine.reminderId
      ? 'Delete this routine? Its reminder will be removed as well.'
      : 'Delete this routine?',
    onConfirm
  );
}

function deleteThenClose(routine: Routine, onDelete: Props['onDelete'], onClose: () => void) {
  askToDeleteRoutine(routine, () => {
    onDelete(routine)
      .then(onClose)
      .catch(() => undefined);
  });
}

function ViewCard({ routine, onClose, onEdit, onDelete }: Props & { routine: Routine }) {
  return (
    <GlassCardFrame
      title="Routine Details"
      leading={NO_HEADING}
      onClose={onClose}
      onEdit={onEdit}
      editLabel="Edit Routine"
      onDelete={() => deleteThenClose(routine, onDelete, onClose)}>
      <CardHeading>{routine.name || EMPTY_DISPLAY}</CardHeading>
      <CardRow>
        <ReadField label="Repeats">{getRoutineColumn(routine.type).label}</ReadField>
        <ReadField label="When">{formatRoutineSchedule(routine) || EMPTY_DISPLAY}</ReadField>
      </CardRow>
      <CardRow>
        <ReadField label="Reminder">
          {(routine.reminderId && describeRoutineRemind(routine)) || 'None'}
        </ReadField>
        <ReadField label="Task">
          {routine.hasTask ? (CategoryLabel[routine.taskCategory] ?? 'Personal') : 'None'}
        </ReadField>
      </CardRow>
      <ReadField label="Description">{routine.description?.trim() || EMPTY_DISPLAY}</ReadField>
    </GlassCardFrame>
  );
}

function FormCard({ mode, routine, type, onClose, onSubmit, onDelete }: Props) {
  const styles = useThemedStyles(makeStyles);
  const isEdit = mode === 'edit';
  const [values, setValues] = useState<RoutineFormValues>(() =>
    isEdit && routine ? routineValuesFromRoutine(routine) : createInitialRoutineValues(type)
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function update(patch: Partial<RoutineFormValues>) {
    setValues((current) => ({ ...current, ...patch }));
    setError('');
  }

  async function submit() {
    if (saving) return;
    const problem = validateRoutineForm(values);
    if (problem) return setError(problem);
    setSaving(true);
    try {
      await onSubmit(values);
      onClose();
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : isEdit
            ? 'Failed to update routine.'
            : 'Failed to create routine.'
      );
      setSaving(false);
    }
  }

  const routineType = Number(values.type);
  const isWeekly = routineType === RoutineType.Weekly;
  const isMonthly = routineType === RoutineType.Monthly;
  const isYearly = routineType === RoutineType.Yearly;
  const showsShortMonthHint = isMonthly
    ? values.dayOfMonth > 28
    : isYearly && values.month === 2 && values.dayOfMonth === 29;
  const remind = parseClockParts(values.remindClock);
  const setRemind = (patch: Partial<ClockParts>) =>
    update({ remindClock: buildClockFromParts({ ...remind, ...patch }) });

  return (
    <GlassCardFrame
      title={isEdit ? 'Edit Routine' : getRoutineColumn(routineType).addLabel}
      leading={NO_HEADING}
      onClose={onClose}
      error={error}
      footer={
        <GlassCardFooter
          submitLabel={isEdit ? 'Save Routine' : 'Add Routine'}
          onSubmit={submit}
          onCancel={onClose}
          onDelete={
            isEdit && routine ? () => deleteThenClose(routine, onDelete, onClose) : undefined
          }
          disabled={saving}
        />
      }>
      {isEdit ? null : (
        <FormField label="Repeats">
          <SelectField
            variant="card"
            value={values.type}
            options={REPEAT_OPTIONS}
            onChange={(next) => update({ type: next })}
            accessibilityLabel="Repeats"
          />
        </FormField>
      )}

      <FormField label={`${getRoutineColumn(routineType).label} Routine`}>
        <CardTextInput
          value={values.name}
          onChangeText={(name) => update({ name })}
          placeholder="What do you do on this routine?"
          maxLength={ROUTINE_NAME_MAX_LENGTH}
          editable={!saving}
        />
      </FormField>

      {isWeekly ? (
        <FormField label="Day of week">
          <SelectField
            variant="card"
            value={values.dayOfWeek}
            options={DAY_OF_WEEK_OPTIONS}
            onChange={(dayOfWeek) => update({ dayOfWeek })}
            accessibilityLabel="Day of week"
            placeholder="Select day"
          />
        </FormField>
      ) : null}

      {isYearly ? (
        <CardRow>
          <FormField label="Month">
            <SelectField
              variant="card"
              value={values.month}
              options={MONTH_OPTIONS}
              // Keep the day inside the new month: 31 March moved to April is the 30th.
              onChange={(month) =>
                update({ month, dayOfMonth: Math.min(values.dayOfMonth, daysInMonth(month)) })
              }
              accessibilityLabel="Month"
            />
          </FormField>
          <FormField label="Day">
            <SelectField
              variant="card"
              value={values.dayOfMonth}
              options={dayOfMonthOptions(daysInMonth(values.month))}
              onChange={(dayOfMonth) => update({ dayOfMonth })}
              accessibilityLabel="Day of month"
            />
          </FormField>
        </CardRow>
      ) : null}

      {isMonthly ? (
        <FormField label="Day of month">
          <SelectField
            variant="card"
            value={values.dayOfMonth}
            options={dayOfMonthOptions()}
            onChange={(dayOfMonth) => update({ dayOfMonth })}
            accessibilityLabel="Day of month"
          />
        </FormField>
      ) : null}

      {showsShortMonthHint ? <Text style={styles.hint}>{ROUTINE_SHORT_MONTH_HINT}</Text> : null}

      <FormField label="Time">
        <DateField
          mode="time"
          value={clockToDate(values.dueClock)}
          onChange={(date) => update({ dueClock: toClock(date) })}
          webValue={values.dueClock}
          webPlaceholder="HH:mm"
          onWebChange={(dueClock) => update({ dueClock })}
        />
      </FormField>

      <FormField label="Description">
        <CardTextInput
          value={values.description}
          onChangeText={(description) => update({ description })}
          placeholder="Any details?"
          maxLength={ROUTINE_DESCRIPTION_MAX_LENGTH}
          multiline
          editable={!saving}
        />
      </FormField>

      <View style={styles.extras}>
        <SwitchRow
          label="Create reminder"
          value={values.hasReminder}
          onChange={(hasReminder) => update({ hasReminder })}
        />
        {values.hasReminder ? (
          <FormField label="Remind at">
            <View style={styles.remindTime}>
              <SelectField
                style={styles.flex}
                variant="card"
                value={remind.hour}
                options={HOUR_OPTIONS}
                onChange={(hour) => setRemind({ hour })}
                accessibilityLabel="Remind at hour"
              />
              <SelectField
                style={styles.flex}
                variant="card"
                value={remind.minute}
                options={MINUTE_OPTIONS}
                onChange={(minute) => setRemind({ minute })}
                accessibilityLabel="Remind at minute"
              />
              <SelectField
                style={styles.flex}
                variant="card"
                value={remind.period}
                options={PERIOD_OPTIONS}
                onChange={(period) => setRemind({ period })}
                accessibilityLabel="Remind at AM or PM"
              />
            </View>
          </FormField>
        ) : null}
        <SwitchRow
          label="Create task"
          value={values.hasTask}
          onChange={(hasTask) => update({ hasTask })}
        />
        {values.hasTask ? (
          <>
            <FormField label="Task category">
              <SelectField
                variant="card"
                value={values.taskCategory}
                options={CATEGORY_OPTIONS}
                onChange={(taskCategory) => update({ taskCategory })}
                accessibilityLabel="Task category"
              />
            </FormField>
            <Text style={styles.hint}>{routineTaskHint(routineType, values.taskCategory)}</Text>
          </>
        ) : null}
      </View>
    </GlassCardFrame>
  );
}

/** The web Settings page's switch: a pill whose thumb slides right, violet when on. */
function SwitchRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.switchRow}>
      <Text style={styles.switchLabel}>{label}</Text>
      <Pressable
        onPress={() => onChange(!value)}
        hitSlop={8}
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityState={{ checked: value }}
        style={[styles.switch, value && styles.switchOn]}>
        <Animated.View
          style={[
            styles.thumb,
            {
              transform: [{ translateX: value ? SWITCH_TRAVEL : 0 }],
              transitionProperty: 'transform',
              transitionDuration: 200,
            },
          ]}
        />
      </Pressable>
    </View>
  );
}

const SWITCH_WIDTH = 41.6;
const THUMB = 17.6;
const SWITCH_PAD = 2.9;
const SWITCH_TRAVEL = SWITCH_WIDTH - THUMB - SWITCH_PAD * 2 - 2;

const makeStyles = (palette: Palette) => {
  const glass = glassColors(palette);
  const light = palette.name === 'light';
  return StyleSheet.create({
    flex: { flex: 1 },
    hint: {
      marginTop: -6,
      fontFamily: fonts.regular,
      fontSize: 11.5,
      lineHeight: 16,
      color: glass.muted,
    },
    remindTime: { flexDirection: 'row', gap: 8 },
    extras: { gap: 14, paddingBottom: 6 },
    switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    switchLabel: {
      fontFamily: fonts.semibold,
      fontSize: 11,
      letterSpacing: 0.55,
      textTransform: 'uppercase',
      color: glass.label,
    },
    switch: {
      width: SWITCH_WIDTH,
      height: 23.2,
      justifyContent: 'center',
      paddingHorizontal: SWITCH_PAD,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.153)' : 'rgba(255, 255, 255, 0.18)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
    },
    switchOn: { borderColor: 'rgba(139, 92, 246, 0.7)', backgroundColor: '#7c3aed' },
    thumb: {
      width: THUMB,
      height: THUMB,
      borderRadius: 999,
      backgroundColor: light ? '#1e293b' : '#f8fafc',
    },
  });
};
