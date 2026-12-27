import { useMemo, useState } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Pressable } from '@/components/Pressable';
import { AppPage } from '@/components/app/AppPage';
import { SwipeActions, rowToolActions } from '@/components/app/SwipeActions';
import { HeaderAddButton, SearchField } from '@/components/app/HeaderControls';
import {
  NoteComposerCard,
  confirmDeleteNote,
  type NoteCardMode,
} from '@/components/notes/NoteComposerCard';
import { NoteRichText } from '@/components/notes/NoteRichText';
import { Icon, Text } from '@/components/ui';
import {
  NOTE_ACCENT_COLOR,
  noteMatchesSearch,
  orderNotes,
  toNoteCard,
  type NoteAccent,
  type NoteCard,
} from '@/lib/notes';
import { listItemEntering } from '@/lib/listAnimation';
import { useCreateNote, useDeleteNote, useNotes, useUpdateNote } from '@/lib/queries';
import { usePullToRefresh } from '@/lib/usePullToRefresh';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * Notes, after ksetaria-web's NotesPage at phone width (shared/notes.css
 * @media max-width 1180px): search and a "+" in the header, then the notes in
 * one column, each a short card with a coloured top edge. The Home widget's
 * draft leads the list, marked Draft. A tap opens the note, where its
 * checkboxes can be ticked; the pencil edits it.
 */

/** Four lines of body show on a card; more ends in "...". */
const BODY_LINE_HEIGHT = 17;
const BODY_MAX_LINES = 4;
/** NoteRichText's gap between blocks. */
const BLOCK_GAP = 7;

export { PageErrorScreen as ErrorBoundary } from '@/components/app/ErrorScreen';

export default function NotesScreen() {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [search, setSearch] = useState('');
  // The card keeps its mode and note while it fades out, so closing never
  // flashes a different card; only `open` changes.
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<NoteCardMode>('create');
  const [active, setActive] = useState<NoteCard | null>(null);
  // The one note whose swipe tools are open, if any.
  const [swipedId, setSwipedId] = useState<string | null>(null);

  const notesQuery = useNotes();
  const pullToRefresh = usePullToRefresh(notesQuery.refetch);
  const createNote = useCreateNote();
  const updateNote = useUpdateNote();
  const deleteNote = useDeleteNote();

  const notes = useMemo(
    () =>
      orderNotes((notesQuery.data ?? []).map(toNoteCard)).filter((note) =>
        noteMatchesSearch(note, search)
      ),
    [notesQuery.data, search]
  );

  function close() {
    setOpen(false);
  }

  async function submit(values: { title: string; body: string; accent: NoteAccent }) {
    if (mode === 'edit' && active) await updateNote.mutateAsync({ id: active.id, payload: values });
    else await createNote.mutateAsync(values);
  }

  async function duplicate(note: NoteCard) {
    try {
      await createNote.mutateAsync({ title: note.title, body: note.body, accent: note.accent });
    } catch (error) {
      Alert.alert(
        'Could not duplicate the note',
        error instanceof Error ? error.message : 'Please try again.'
      );
    }
  }

  /** Ticked while reading: moved at once, put back if the save fails. */
  function toggleCheck(nextBody: string) {
    if (!active) return;
    const previous = active;
    setActive({ ...previous, body: nextBody });
    updateNote.mutate(
      {
        id: previous.id,
        payload: { title: previous.title, body: nextBody, accent: previous.accent },
      },
      { onError: () => setActive(previous) }
    );
  }

  return (
    <AppPage
      title="Notes"
      stacked
      headerControls={
        <>
          <SearchField value={search} onChangeText={setSearch} label="Search notes" />
          <HeaderAddButton
            label="Note"
            onPress={() => {
              setActive(null);
              setMode('create');
              setOpen(true);
            }}
          />
        </>
      }>
      {notesQuery.isPending ? (
        <Text style={styles.message} accessibilityLiveRegion="polite">
          Loading notes...
        </Text>
      ) : notesQuery.isError ? (
        <Text style={[styles.message, styles.error]} accessibilityRole="alert">
          {notesQuery.error.message || 'Failed to load notes.'}
        </Text>
      ) : (
        <FlatList
          data={notes}
          keyExtractor={(note) => note.id}
          contentContainerStyle={[styles.list, notes.length === 0 && styles.listEmpty]}
          renderItem={({ item, index }) => {
            const isOpen = swipedId === item.id;
            return (
              // Swiped left, as in Daily Logs: edit, duplicate or delete.
              <SwipeActions
                actions={rowToolActions({
                  onEdit: () => {
                    setActive(item);
                    setMode('edit');
                    setOpen(true);
                  },
                  onDuplicate: () => void duplicate(item),
                  onDelete: () => confirmDeleteNote(item, () => deleteNote.mutate(item.id)),
                })}
                open={isOpen}
                onOpenChange={(next) =>
                  setSwipedId((current) => (next ? item.id : current === item.id ? null : current))
                }>
                <NoteCardView
                  note={item}
                  index={index}
                  // A tap on an open card only closes it.
                  onPress={
                    isOpen
                      ? () => setSwipedId(null)
                      : () => {
                          setActive(item);
                          setMode('view');
                          setOpen(true);
                        }
                  }
                />
              </SwipeActions>
            );
          }}
          extraData={swipedId}
          onScrollBeginDrag={() => setSwipedId(null)}
          ListEmptyComponent={
            <View style={styles.empty} accessibilityLiveRegion="polite">
              <Icon ios="book.closed" android="menu_book" size={40} color={palette.textMuted} />
              <Text style={styles.message}>
                {search.trim() ? 'No notes match your search.' : 'There are no notes yet.'}
              </Text>
            </View>
          }
          refreshControl={<RefreshControl {...pullToRefresh} tintColor={palette.textMuted} />}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        />
      )}

      <NoteComposerCard
        mode={mode}
        visible={open}
        note={active}
        onClose={close}
        onEdit={() => setMode('edit')}
        onSubmit={submit}
        onToggleCheck={toggleCheck}
        onDelete={(note) => deleteNote.mutateAsync(note.id).then(() => undefined)}
      />
    </AppPage>
  );
}

function NoteCardView({
  note,
  index,
  onPress,
}: {
  note: NoteCard;
  index: number;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const [bodyHeight, setBodyHeight] = useState(0);
  // The card shows the note's first lines whole, as the web stops at the last
  // line that fits rather than cutting one through the middle. Blocks are
  // spaced apart, so the room allows for a gap between each.
  // Runs of blank lines count as one, so a spaced-out note still previews.
  const lines = note.body.replace(/\n\s*\n(\s*\n)+/g, '\n\n').split('\n');
  const preview = lines.slice(0, BODY_MAX_LINES).join('\n');
  const limit = BODY_LINE_HEIGHT * BODY_MAX_LINES + BLOCK_GAP * (BODY_MAX_LINES - 1);
  const truncated = lines.length > BODY_MAX_LINES || bodyHeight > limit + 1;

  return (
    <Animated.View entering={listItemEntering(index)}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={note.title || note.body.slice(0, 60)}
        style={({ pressed }) => [
          styles.card,
          { borderTopColor: NOTE_ACCENT_COLOR[note.accent] },
          note.isDraft && styles.cardDraft,
          pressed && styles.cardPressed,
        ]}>
        {note.isDraft ? <Text style={styles.draftBadge}>Draft</Text> : null}
        {note.title.trim() ? (
          <Text style={styles.title} numberOfLines={2}>
            {note.title}
          </Text>
        ) : null}
        <View style={[styles.bodyClip, { maxHeight: limit }]}>
          <View onLayout={(event) => setBodyHeight(event.nativeEvent.layout.height)}>
            <NoteRichText value={preview} textStyle={styles.body} maxHeight={limit} />
          </View>
        </View>
        {truncated ? <Text style={styles.ellipsis}>...</Text> : null}
        {note.updatedOn ? <Text style={styles.meta}>{note.updatedOn}</Text> : null}
      </Pressable>
    </Animated.View>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    list: { padding: 16, gap: 12 },
    listEmpty: { flexGrow: 1, justifyContent: 'center' },
    empty: { alignItems: 'center', gap: 10 },
    message: {
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 21,
      color: light ? 'rgba(51, 65, 85, 0.72)' : 'rgba(226, 232, 240, 0.72)',
      textAlign: 'center',
      padding: 16,
    },
    error: { color: light ? '#dc2626' : '#f87171' },
    card: {
      gap: 8,
      paddingTop: 12,
      paddingBottom: 11,
      paddingHorizontal: 13.5,
      borderRadius: 14,
      borderWidth: 1,
      borderTopWidth: 2,
      borderColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
      backgroundColor: light ? 'rgba(241, 245, 249, 0.72)' : 'rgba(24, 24, 27, 0.72)',
      boxShadow: light ? '0 6px 14px rgba(15, 23, 42, 0.07)' : '0 8px 18px rgba(0, 0, 0, 0.22)',
      overflow: 'hidden',
    },
    cardDraft: { borderStyle: 'dashed' },
    cardPressed: {
      borderColor: light ? 'rgba(15, 23, 42, 0.153)' : 'rgba(255, 255, 255, 0.18)',
      transform: [{ translateY: -1 }],
    },
    draftBadge: {
      alignSelf: 'flex-start',
      overflow: 'hidden',
      paddingVertical: 2,
      paddingHorizontal: 9,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: 'rgba(196, 181, 253, 0.45)',
      backgroundColor: 'rgba(167, 139, 250, 0.16)',
      color: light ? '#6d28d9' : '#ddd6fe',
      fontFamily: fonts.semibold,
      fontSize: 11,
      letterSpacing: 0.66,
      textTransform: 'uppercase',
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 14,
      lineHeight: 18,
      color: light ? '#1e293b' : '#ffffff',
    },
    // The body gives way when the card is full, so the date always shows.
    bodyClip: { overflow: 'hidden', flexShrink: 1 },
    body: {
      fontFamily: fonts.regular,
      fontSize: 12.5,
      lineHeight: BODY_LINE_HEIGHT,
      color: light ? 'rgba(51, 65, 85, 0.82)' : 'rgba(226, 232, 240, 0.82)',
    },
    ellipsis: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 15,
      color: light ? 'rgba(51, 65, 85, 0.82)' : 'rgba(226, 232, 240, 0.82)',
    },
    meta: {
      fontFamily: fonts.regular,
      fontSize: 11,
      letterSpacing: 0.22,
      color: light ? 'rgba(51, 65, 85, 0.6)' : 'rgba(226, 232, 240, 0.6)',
    },
  });
};
