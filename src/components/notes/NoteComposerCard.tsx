import { useRef, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import {
  CardTextInput,
  GlassCardFooter,
  GlassCardFrame,
  GlassFormPage,
  confirmDelete,
  glassColors,
} from '@/components/app/GlassCard';
import { Text } from '@/components/ui';
import {
  NOTE_ACCENTS,
  NOTE_ACCENT_COLOR,
  NOTE_BODY_MAX_LENGTH,
  NOTE_TITLE_MAX_LENGTH,
  pickRandomAccent,
  toggleChecklistItem,
  type NoteAccent,
  type NoteCard,
} from '@/lib/notes';
import { fonts, type Palette } from '@/theme';

import { NoteEditor, type FormatState, type NoteRichEditorHandle } from './NoteEditor';
import { NoteFormatToolbar } from './NoteFormatToolbar';
import { NoteRichText } from './NoteRichText';
import { useThemedStyles } from '@/lib/themeContext';

/*
 * ksetaria-web's NoteComposerCard: reading a note ("view", with Edit and
 * Delete, and checkboxes that can be ticked), adding one and editing one.
 * Its header carries only the buttons. The body is written in the web's own
 * rich editor, with the same toolbar, storing the same markdown.
 */

export type NoteCardMode = 'view' | 'create' | 'edit';

export type NoteFormValues = { title: string; body: string; accent: NoteAccent | '' };

type Props = {
  mode: NoteCardMode;
  visible: boolean;
  note: NoteCard | null;
  onClose: () => void;
  onEdit: () => void;
  /** create and edit; resolves once saved. */
  onSubmit: (values: { title: string; body: string; accent: NoteAccent }) => Promise<void>;
  /** A box ticked while reading: the note's new text, saved straight away. */
  onToggleCheck: (nextBody: string) => void;
  onDelete: (note: NoteCard) => Promise<void>;
};

const NO_HEADING = <View />;
const EDITOR_PADDING = { top: 10, right: 12, bottom: 10, left: 12 };

export function NoteComposerCard(props: Props) {
  const { mode, visible, note, onClose } = props;
  if (mode === 'view' && !note) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {mode === 'view' && note ? <ViewCard {...props} note={note} /> : <FormPage {...props} />}
    </Modal>
  );
}

/** Asks before a note is deleted. */
export function confirmDeleteNote(note: NoteCard, onConfirm: () => void) {
  confirmDelete({ kind: 'Note', name: note.title }, onConfirm);
}

function askToDelete(note: NoteCard, onDelete: Props['onDelete'], onClose: () => void) {
  confirmDeleteNote(note, () => {
    onDelete(note)
      .then(onClose)
      .catch(() => undefined);
  });
}

function ViewCard({ note, onClose, onEdit, onToggleCheck, onDelete }: Props & { note: NoteCard }) {
  const styles = useThemedStyles(makeStyles);
  const title = note.title.trim();
  return (
    <GlassCardFrame
      title="Note"
      leading={NO_HEADING}
      onClose={onClose}
      onEdit={onEdit}
      editLabel="Edit note"
      onDelete={() => askToDelete(note, onDelete, onClose)}>
      {title ? <Text style={styles.detailsTitle}>{title}</Text> : null}
      {note.body ? (
        <NoteRichText
          value={note.body}
          textStyle={styles.detailsBody}
          onToggleCheck={(index) => onToggleCheck(toggleChecklistItem(note.body, index))}
        />
      ) : (
        <Text style={styles.detailsBody}>—</Text>
      )}
      {note.updatedOn ? <Text style={styles.meta}>{note.updatedOn}</Text> : null}
    </GlassCardFrame>
  );
}

function FormPage({ mode, note, onClose, onSubmit, onDelete }: Props) {
  const styles = useThemedStyles(makeStyles);
  const isEdit = mode === 'edit';
  // No colour is picked for a new note: saving without one gives it a random colour.
  const [values, setValues] = useState<NoteFormValues>(() => ({
    title: isEdit ? (note?.title ?? '') : '',
    body: isEdit ? (note?.body ?? '') : '',
    accent: isEdit ? (note?.accent ?? '') : '',
  }));
  const editor = useRef<NoteRichEditorHandle>(null);
  const [formatState, setFormatState] = useState<FormatState | undefined>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function update<K extends keyof NoteFormValues>(key: K, value: NoteFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setError('');
  }

  async function submit() {
    if (values.title.trim().length > NOTE_TITLE_MAX_LENGTH) {
      return setError(`Note title must be ${NOTE_TITLE_MAX_LENGTH} characters or fewer.`);
    }
    if (!values.body.trim()) return setError('Write a note before saving.');
    if (values.body.trim().length > NOTE_BODY_MAX_LENGTH) {
      return setError(`Note must be ${NOTE_BODY_MAX_LENGTH} characters or fewer.`);
    }
    setSaving(true);
    try {
      await onSubmit({
        title: values.title.trim(),
        body: values.body.trim(),
        accent: values.accent || pickRandomAccent(),
      });
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save the note.');
      setSaving(false);
    }
  }

  return (
    // The note box takes the room left over, so the toolbar, the colours and
    // the buttons stay in view with the keyboard up.
    <GlassFormPage
      label={isEdit ? 'Edit Note' : 'Add Note'}
      onClose={onClose}
      error={error}
      fill
      footer={
        <GlassCardFooter
          onSubmit={submit}
          onCancel={onClose}
          onDelete={isEdit && note ? () => askToDelete(note, onDelete, onClose) : undefined}
          disabled={saving}
        />
      }>
      <View style={styles.formField}>
        <Text style={styles.formLabel}>Title</Text>
        <CardTextInput
          value={values.title}
          onChangeText={(text) => update('title', text)}
          placeholder="What do you want to take note about?"
          maxLength={NOTE_TITLE_MAX_LENGTH}
          editable={!saving}
          autoComplete="off"
        />
      </View>

      <View style={[styles.formField, styles.flex]}>
        <Text style={styles.formLabel}>Note</Text>
        <View style={styles.flex}>
          <NoteEditor
            ref={editor}
            value={values.body}
            onChange={(text) => update('body', text)}
            onFormatState={setFormatState}
            placeholder="Any details?"
            editable={!saving}
            fontSize={15}
            lineHeight={21}
            padding={EDITOR_PADDING}
            style={styles.editor}
          />
          <NoteFormatToolbar
            onFormat={(action) => editor.current?.format(action)}
            active={formatState}
            disabled={saving}
          />
        </View>
      </View>

      <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Color">
        {NOTE_ACCENTS.map((accent) => (
          <Pressable
            key={accent}
            onPress={() => update('accent', accent)}
            accessibilityRole="radio"
            accessibilityState={{ checked: values.accent === accent }}
            accessibilityLabel={accent}
            hitSlop={4}
            style={[
              styles.swatch,
              { backgroundColor: NOTE_ACCENT_COLOR[accent] },
              values.accent === accent && styles.swatchSelected,
            ]}
          />
        ))}
      </View>
    </GlassFormPage>
  );
}

const makeStyles = (palette: Palette) => {
  const glass = glassColors(palette);
  const light = palette.name === 'light';
  return StyleSheet.create({
    detailsTitle: {
      fontFamily: fonts.bold,
      fontSize: 17,
      lineHeight: 22,
      color: light ? '#1e293b' : '#ffffff',
    },
    detailsBody: {
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 20,
      color: light ? 'rgba(51, 65, 85, 0.9)' : 'rgba(226, 232, 240, 0.9)',
    },
    meta: {
      fontFamily: fonts.regular,
      fontSize: 11.5,
      letterSpacing: 0.25,
      color: light ? 'rgba(51, 65, 85, 0.6)' : 'rgba(226, 232, 240, 0.6)',
    },
    flex: { flex: 1 },
    formField: { gap: 6 },
    formLabel: {
      fontFamily: fonts.semibold,
      fontSize: 11,
      letterSpacing: 0.55,
      textTransform: 'uppercase',
      color: glass.label,
    },
    editor: {
      flex: 1,
      minHeight: 96,
      overflow: 'hidden',
      borderTopLeftRadius: 10,
      borderTopRightRadius: 10,
      borderWidth: 1,
      borderColor: glass.fieldBorder,
      backgroundColor: glass.field,
    },
    swatches: { flexDirection: 'row', alignItems: 'center', gap: 9 },
    swatch: { width: 23, height: 23, borderRadius: 12, borderWidth: 2, borderColor: 'transparent' },
    swatchSelected: { borderColor: light ? 'rgba(15, 23, 42, 0.765)' : 'rgba(255, 255, 255, 0.9)' },
  });
};
