import { useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import {
  CardRow,
  CardTextInput,
  EMPTY_DISPLAY,
  FormField,
  GlassCardFooter,
  GlassCardFrame,
  GlassFormPage,
  confirmDelete,
  glassColors,
} from '@/components/app/GlassCard';
import { DateField } from '@/components/DateField';
import { Text } from '@/components/ui';
import type { CustomHolidayPayload } from '@/lib/api';
import {
  ADD_HOLIDAY_LABEL,
  EDIT_HOLIDAY_LABEL,
  HOLIDAY_DETAILS_LABEL,
  formatCustomHolidayName,
  formatDurationLabel,
  holidayFormValues,
  parseDateKey,
  toDateKey,
  validateHolidayForm,
  type HolidayFormValues,
} from '@/lib/calendar';
import { formatHolidayListDate } from '@/lib/holidays';
import type { CustomHoliday } from '@/lib/types';
import { fonts, type Palette } from '@/theme';
import { useThemedStyles } from '@/lib/themeContext';
import { usePlanningDates } from '@/lib/planningLimit';

/*
 * ksetaria-web's AddHolidayCard: one of your own holidays read ("view", with
 * Edit and Delete), added or edited. Its header carries only the buttons; a
 * new holiday starts on the day selected in the calendar.
 */

export type HolidayCardMode = 'view' | 'create' | 'edit';

type Props = {
  mode: HolidayCardMode;
  visible: boolean;
  /** The day selected: a new holiday's dates, and the day a view describes. */
  dateKey: string;
  entry: CustomHoliday | null;
  onClose: () => void;
  onEdit: () => void;
  /** Resolves once saved; a rejection's message shows on the card. */
  onSubmit: (payload: CustomHolidayPayload) => Promise<void>;
  onDelete: (entry: CustomHoliday) => Promise<void>;
};

const NO_HEADING = <View />;

export function HolidayCard(props: Props) {
  const { mode, visible, entry, onClose } = props;
  if (mode !== 'create' && !entry) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {mode === 'view' && entry ? (
        <ViewCard {...props} entry={entry} />
      ) : (
        <FormCard key={`${mode}:${entry?.id ?? 'new'}`} {...props} />
      )}
    </Modal>
  );
}

function askToDelete(entry: CustomHoliday, onDelete: Props['onDelete'], onClose: () => void) {
  confirmDelete({ kind: 'Holiday', name: entry.name }, () => {
    onDelete(entry)
      .then(onClose)
      .catch(() => undefined);
  });
}

function ViewCard({ entry, dateKey, onClose, onEdit, onDelete }: Props & { entry: CustomHoliday }) {
  const styles = useThemedStyles(makeStyles);
  const notes = entry.notes.trim();
  return (
    <GlassCardFrame
      title={HOLIDAY_DETAILS_LABEL}
      leading={NO_HEADING}
      onClose={onClose}
      onEdit={onEdit}
      editLabel={EDIT_HOLIDAY_LABEL}
      onDelete={() => askToDelete(entry, onDelete, onClose)}>
      <View style={styles.details}>
        <Text style={styles.detailsTitle}>
          {formatCustomHolidayName(entry, dateKey) || entry.name || EMPTY_DISPLAY}
        </Text>
        <Text style={styles.detailsDate}>
          {dateKey ? formatHolidayListDate(dateKey) : EMPTY_DISPLAY}
        </Text>
        {notes ? <Text style={styles.detailsNotes}>{`"${notes}"`}</Text> : null}
      </View>
    </GlassCardFrame>
  );
}

function FormCard({ mode, dateKey, entry, onClose, onSubmit, onDelete }: Props) {
  const styles = useThemedStyles(makeStyles);
  const isEdit = mode === 'edit';
  const planning = usePlanningDates();
  const [values, setValues] = useState<HolidayFormValues>(() =>
    holidayFormValues(dateKey, isEdit ? entry : null)
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function update(patch: Partial<HolidayFormValues>) {
    setValues((current) => ({ ...current, ...patch }));
    setError('');
  }

  // A holiday can't end before it starts: moving From past To carries To
  // along, and a To set before From is pulled up to it.
  function setDateFrom(dateFrom: string) {
    setValues((current) => ({
      ...current,
      dateFrom,
      dateTo: current.dateTo < dateFrom ? dateFrom : current.dateTo,
    }));
    setError('');
  }

  function setDateTo(dateTo: string) {
    update({ dateTo: dateTo < values.dateFrom ? values.dateFrom : dateTo });
  }

  async function submit() {
    const problem = validateHolidayForm(values);
    if (problem) return setError(problem);
    setSaving(true);
    try {
      await onSubmit({
        name: values.name.trim(),
        dateFrom: values.dateFrom,
        dateTo: values.dateTo,
        notes: values.notes.trim(),
      });
      onClose();
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : isEdit
            ? 'Failed to update holiday.'
            : 'Failed to create holiday.'
      );
      setSaving(false);
    }
  }

  const duration = formatDurationLabel(values.dateFrom, values.dateTo);

  return (
    <GlassFormPage
      label={isEdit ? EDIT_HOLIDAY_LABEL : ADD_HOLIDAY_LABEL}
      onClose={onClose}
      error={error}
      footer={
        <GlassCardFooter
          onSubmit={submit}
          onCancel={onClose}
          onDelete={isEdit && entry ? () => askToDelete(entry, onDelete, onClose) : undefined}
          disabled={saving}
        />
      }>
      <FormField label="Holiday name">
        <CardTextInput
          value={values.name}
          onChangeText={(name) => update({ name })}
          placeholder="What's the holiday called?"
          editable={!saving}
          autoComplete="off"
        />
      </FormField>

      <CardRow>
        <FormField label="From">
          <DateField
            value={parseDateKey(values.dateFrom || toDateKey())}
            {...planning}
            onChange={(date) => setDateFrom(toDateKey(date))}
            webValue={values.dateFrom}
            webPlaceholder="YYYY-MM-DD"
            onWebChange={setDateFrom}
          />
        </FormField>
        <FormField label="To">
          <DateField
            value={parseDateKey(values.dateTo || values.dateFrom || toDateKey())}
            {...planning}
            onChange={(date) => setDateTo(toDateKey(date))}
            webValue={values.dateTo}
            webPlaceholder="YYYY-MM-DD"
            onWebChange={setDateTo}
          />
        </FormField>
      </CardRow>

      {duration ? (
        <Text style={styles.duration} accessibilityLiveRegion="polite">
          {duration}
        </Text>
      ) : null}

      <FormField label="Notes" grow>
        <CardTextInput
          value={values.notes}
          onChangeText={(notes) => update({ notes })}
          placeholder="Any details?"
          multiline
          editable={!saving}
        />
      </FormField>
    </GlassFormPage>
  );
}

const makeStyles = (palette: Palette) => {
  const glass = glassColors(palette);
  return StyleSheet.create({
    details: { gap: 13, paddingTop: 8 },
    detailsTitle: { fontFamily: fonts.bold, fontSize: 21.5, lineHeight: 28, color: palette.text },
    detailsDate: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21, color: glass.muted },
    detailsNotes: {
      marginTop: 5,
      fontFamily: fonts.regular,
      fontStyle: 'italic',
      fontSize: 16,
      lineHeight: 24,
      color: palette.text,
    },
    duration: {
      marginTop: -4,
      fontFamily: fonts.medium,
      fontSize: 13.5,
      lineHeight: 18,
      color: glass.muted,
    },
  });
};
