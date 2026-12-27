import { useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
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
  useCardStyles,
  useGlass,
} from '@/components/app/GlassCard';
import { SelectField, type SelectOption } from '@/components/app/HeaderControls';
import { DateField } from '@/components/DateField';
import { Icon, Text } from '@/components/ui';
import {
  CategoryLabel,
  PRIORITY_OPTIONS,
  PriorityLabel,
  REMARKS_MAX_LENGTH,
  STATUS_OPTIONS,
  StatusLabel,
  TASK_TITLE_MAX_LENGTH,
  createInitialFormValues,
  formValuesFromLog,
  formatDeadline12h,
  formatDueDateLine,
  parseDateKey,
  parseDeadline,
  toDateKey,
  toDeadlineString,
  validateForm,
  type DailyLogFormValues,
} from '@/lib/dailyLogs';
import { DAILY_LOG_CATEGORIES, type DailyLog, type DailyLogCategory } from '@/lib/types';

import { CATEGORY_ICON } from './categoryIcons';
import { useThemedStyles } from '@/lib/themeContext';
import { endOfYearsShown, usePlanningDates } from '@/lib/planningLimit';
import type { Palette } from '@/theme';

/*
 * ksetaria-web's DailyLogCard: one glass card in three modes.
 *  - view: "Task Details", opened by tapping a row on a phone, with Edit and
 *    Delete in its header;
 *  - add: "Add Task", from the header's + button;
 *  - edit: "Edit Task", from the details card's pencil.
 */

const CATEGORY_OPTIONS: SelectOption<DailyLogCategory>[] = DAILY_LOG_CATEGORIES.map((value) => ({
  value,
  label: CategoryLabel[value],
}));
const PRIORITY_SELECT: SelectOption<number>[] = PRIORITY_OPTIONS.map((value) => ({
  value,
  label: PriorityLabel[value],
}));
const STATUS_SELECT: SelectOption<number>[] = STATUS_OPTIONS.map((value) => ({
  value,
  label: StatusLabel[value],
}));

export type DailyLogCardMode = 'view' | 'add' | 'edit';

type CardProps = {
  mode: DailyLogCardMode;
  visible: boolean;
  log?: DailyLog | null;
  defaultCategory?: DailyLogCategory;
  onClose: () => void;
  /** add and edit: resolves once saved; a rejection keeps the card open. */
  onSubmit?: (values: DailyLogFormValues) => Promise<void>;
  onEdit?: () => void;
  onDelete?: () => void;
};

export function DailyLogCard(props: CardProps) {
  const { mode, visible, log, onClose } = props;
  if (mode === 'view' && !log) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {mode === 'view' && log ? <DetailsCard {...props} log={log} /> : <FormCard {...props} />}
    </Modal>
  );
}

function DetailsCard({ log, onClose, onEdit, onDelete }: CardProps & { log: DailyLog }) {
  const icon = CATEGORY_ICON[log.category];
  const deadline = formatDeadline12h(log.deadline);
  const priority = Number(log.priority) > 0 ? PriorityLabel[Number(log.priority)] : '';
  return (
    <GlassCardFrame
      title="Task Details"
      leading={
        <View accessibilityRole="image" accessibilityLabel={CategoryLabel[log.category]}>
          <Icon ios={icon.ios} android={icon.android} size={28} color={icon.color} />
        </View>
      }
      onClose={onClose}
      onEdit={onEdit}
      editLabel="Edit Task"
      onDelete={onDelete}>
      <CardHeading>{log.task || EMPTY_DISPLAY}</CardHeading>
      <CardRow>
        <ReadField label="Date">{log.date ? formatDueDateLine(log.date) : EMPTY_DISPLAY}</ReadField>
        <ReadField label="Deadline">{deadline || EMPTY_DISPLAY}</ReadField>
      </CardRow>
      <CardRow>
        <ReadField label="Priority">{priority || EMPTY_DISPLAY}</ReadField>
        <ReadField label="Status">{StatusLabel[log.status] || EMPTY_DISPLAY}</ReadField>
      </CardRow>
      <ReadField label="Remarks">{log.remarks?.trim() || EMPTY_DISPLAY}</ReadField>
    </GlassCardFrame>
  );
}

function FormCard({
  mode,
  log,
  defaultCategory = 'work_tasks',
  onClose,
  onSubmit,
  onDelete,
}: CardProps) {
  const glass = useGlass();
  const cardStyles = useCardStyles();
  const styles = useThemedStyles(makeStyles);
  const isEdit = mode === 'edit';
  const planning = usePlanningDates();
  const [values, setValues] = useState<DailyLogFormValues>(() =>
    log && isEdit ? formValuesFromLog(log) : createInitialFormValues(toDateKey(), defaultCategory)
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function update<K extends keyof DailyLogFormValues>(key: K, value: DailyLogFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setError('');
  }

  async function submit() {
    const problem = validateForm(values);
    if (problem) return setError(problem);
    setSaving(true);
    try {
      await onSubmit?.(values);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the task.');
      setSaving(false);
    }
  }

  const deadlineDate = parseDeadline(values.deadline);

  return (
    <GlassFormPage
      label={isEdit ? 'Edit Task' : 'Add Task'}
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
      <FormField label="Task">
        <CardTextInput
          value={values.task}
          onChangeText={(text) => update('task', text)}
          placeholder="What are you working on?"
          maxLength={TASK_TITLE_MAX_LENGTH}
          editable={!saving}
        />
      </FormField>

      <CardRow>
        <FormField label="Date">
          <DateField
            value={values.date ? parseDateKey(values.date) : new Date()}
            {...planning}
            onChange={(date) => update('date', toDateKey(date))}
            webValue={values.date}
            webPlaceholder="YYYY-MM-DD"
            onWebChange={(text) => update('date', text)}
          />
        </FormField>
        <FormField label="Category">
          <SelectField
            variant="card"
            value={values.category}
            options={CATEGORY_OPTIONS}
            onChange={(next) => update('category', next)}
            accessibilityLabel="Category"
          />
        </FormField>
      </CardRow>

      <CardRow>
        <FormField label="Priority">
          <SelectField
            variant="card"
            value={values.priority}
            options={PRIORITY_SELECT}
            onChange={(next) => update('priority', next)}
            accessibilityLabel="Priority"
            placeholder="Select priority"
          />
        </FormField>
        <FormField label="Status">
          <SelectField
            variant="card"
            value={values.status}
            options={STATUS_SELECT}
            onChange={(next) => update('status', next as DailyLogFormValues['status'])}
            accessibilityLabel="Status"
          />
        </FormField>
      </CardRow>

      <FormField label="Deadline">
        {Platform.OS === 'web' || deadlineDate ? (
          <View style={styles.deadlineRow}>
            <View style={styles.flex}>
              <DateField
                mode="datetime"
                value={deadlineDate ?? new Date()}
                minimumDate={planning.minimumDate}
                maximumDate={endOfYearsShown()}
                onChange={(date) => update('deadline', toDeadlineString(date))}
                webValue={values.deadline}
                webPlaceholder="dd-mm-yyyy hh:mm"
                onWebChange={(text) => update('deadline', text)}
              />
            </View>
            {deadlineDate ? (
              <Pressable
                onPress={() => update('deadline', '')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Clear deadline">
                <Icon ios="xmark.circle.fill" android="cancel" size={20} color={glass.muted} />
              </Pressable>
            ) : null}
          </View>
        ) : (
          <Pressable
            onPress={() => {
              const date = new Date();
              date.setHours(17, 0, 0, 0);
              update('deadline', toDeadlineString(date));
            }}
            accessibilityRole="button"
            accessibilityLabel="Add a deadline"
            style={({ pressed }) => [
              cardStyles.input,
              styles.addDeadline,
              pressed && cardStyles.inputPressed,
            ]}>
            <Text style={cardStyles.placeholderText}>dd-mm-yyyy hh:mm</Text>
            <Icon ios="calendar.badge.clock" android="schedule" size={16} color={glass.muted} />
          </Pressable>
        )}
      </FormField>

      <FormField label="Remarks" grow>
        <CardTextInput
          value={values.remarks}
          onChangeText={(text) => update('remarks', text)}
          placeholder="Any details?"
          maxLength={REMARKS_MAX_LENGTH}
          multiline
          editable={!saving}
        />
      </FormField>
    </GlassFormPage>
  );
}

/** Asks before a daily log is deleted. */
export function confirmDeleteDailyLog(log: DailyLog, onConfirm: () => void) {
  confirmDelete({ kind: 'Daily Log', name: log.task }, onConfirm);
}

const makeStyles = (palette: Palette) => {
  return StyleSheet.create({
    flex: { flex: 1 },
    deadlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    addDeadline: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
  });
};
