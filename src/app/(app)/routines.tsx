import { useMemo, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Pressable } from '@/components/Pressable';
import { useSignedInUser } from '@/auth/AuthProvider';
import { AppPage } from '@/components/app/AppPage';
import { HeaderAddButton, SearchField } from '@/components/app/HeaderControls';
import { SwipeActions, rowToolActions, type SwipeAction } from '@/components/app/SwipeActions';
import {
  RoutineCard,
  askToDeleteRoutine,
  type RoutineCardMode,
} from '@/components/routines/RoutineCard';
import { Icon, Text } from '@/components/ui';
import { listItemEntering } from '@/lib/listAnimation';
import { useDeleteRoutine, useRoutines, useSaveRoutine } from '@/lib/queries';
import {
  ROUTINES_LOCKED_BODY,
  ROUTINES_LOCKED_HINT,
  ROUTINES_LOCKED_TITLE,
  ROUTINE_COLUMNS,
  ROUTINE_COLUMN_TONE,
  RoutineType,
  compareRoutines,
  describeRoutineRemind,
  hasRoutinesAccess,
  routineMatchesSearch,
  routineRowTone,
  routineValuesFromRoutine,
  toRoutinePayload,
  toRoutineRows,
  type Routine,
  type RoutineFormValues,
  type RoutineRow,
  type RoutineTypeValue,
} from '@/lib/routines';
import { usePullToRefresh } from '@/lib/usePullToRefresh';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * Routines, after ksetaria-web's RoutinesPage at phone width (shared and noir
 * routines.css, max-width 640px): search and a square "+" in the header, then
 * the four cadences stacked, each folded to its title and count until tapped,
 * its arrow on the right. Each routine is a row of its own, coloured down its
 * left edge by its weekday, date, month or part of the day, and swiped left for
 * Edit, Duplicate and Delete. Free accounts see why the page is locked instead.
 */

type ColumnProps = (typeof ROUTINE_COLUMNS)[number];

/** Day labels share a width per column so every time and name lines up. */
const DAY_WIDTH: Record<number, number> = {
  [RoutineType.Daily]: 0,
  [RoutineType.Weekly]: 34,
  [RoutineType.Monthly]: 38,
  [RoutineType.Yearly]: 50,
};

export { PageErrorScreen as ErrorBoundary } from '@/components/app/ErrorScreen';

export default function RoutinesScreen() {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { user } = useSignedInUser();
  const canUseRoutines = hasRoutinesAccess(user.subscription);
  const [search, setSearch] = useState('');
  // The card keeps its mode and routine while it fades out; only `open` changes.
  const [card, setCard] = useState<{
    open: boolean;
    mode: RoutineCardMode;
    type: RoutineTypeValue;
    routine: Routine | null;
  }>({ open: false, mode: 'add', type: RoutineType.Daily, routine: null });

  // The one routine whose swipe tools are open, if any, across all four columns.
  const [swipedId, setSwipedId] = useState<string | null>(null);

  const routinesQuery = useRoutines();
  const pullToRefresh = usePullToRefresh(routinesQuery.refetch);
  const save = useSaveRoutine();
  const remove = useDeleteRoutine();

  const byType = useMemo(() => {
    const grouped = new Map<number, Routine[]>(ROUTINE_COLUMNS.map(({ type }) => [type, []]));
    for (const routine of routinesQuery.data ?? []) {
      if (routineMatchesSearch(routine, search)) grouped.get(Number(routine.type))?.push(routine);
    }
    for (const list of grouped.values()) list.sort(compareRoutines);
    return grouped;
  }, [routinesQuery.data, search]);

  async function submit(values: RoutineFormValues) {
    await save.mutateAsync({
      id: card.mode === 'edit' ? card.routine?.id : undefined,
      payload: toRoutinePayload(values),
    });
  }

  async function duplicate(routine: Routine) {
    try {
      // Saved as if it were entered again by hand.
      await save.mutateAsync({ payload: toRoutinePayload(routineValuesFromRoutine(routine)) });
    } catch (error) {
      Alert.alert(
        'Could not duplicate the routine',
        error instanceof Error ? error.message : 'Please try again.'
      );
    }
  }

  /** Swiped left, as in Daily Logs: edit, duplicate or delete without opening it. */
  function swipeActions(routine: Routine): SwipeAction[] {
    return rowToolActions({
      onEdit: () => setCard({ open: true, mode: 'edit', type: routine.type, routine }),
      onDuplicate: () => void duplicate(routine),
      onDelete: () => askToDeleteRoutine(routine, () => remove.mutate(routine.id)),
    });
  }

  function body() {
    if (!canUseRoutines) return <LockedPanel />;
    if (routinesQuery.isPending) return <Text style={styles.message}>Loading routines...</Text>;
    if (routinesQuery.isError) {
      return (
        <Text style={[styles.message, styles.error]} accessibilityRole="alert">
          {routinesQuery.error.message || 'Failed to load routines.'}
        </Text>
      );
    }
    return ROUTINE_COLUMNS.map((column, index) => (
      <RoutineColumn
        key={column.type}
        column={column}
        index={index}
        routines={byType.get(column.type) ?? []}
        emptyMessage={search.trim() ? 'No matches.' : column.emptyMessage}
        onSelect={(routine) => setCard({ open: true, mode: 'view', type: routine.type, routine })}
        swipe={{ openId: swipedId, setOpenId: setSwipedId, actionsFor: swipeActions }}
      />
    ));
  }

  return (
    <AppPage
      title="Routines"
      stacked
      headerControls={
        canUseRoutines ? (
          <>
            <SearchField value={search} onChangeText={setSearch} label="Search routines" />
            <HeaderAddButton
              label="Routine"
              onPress={() =>
                setCard({ open: true, mode: 'add', type: RoutineType.Daily, routine: null })
              }
            />
          </>
        ) : undefined
      }>
      <ScrollView
        contentContainerStyle={[styles.page, !canUseRoutines && styles.pageCentered]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScrollBeginDrag={() => setSwipedId(null)}
        refreshControl={
          canUseRoutines ? (
            <RefreshControl {...pullToRefresh} tintColor={palette.textMuted} />
          ) : undefined
        }>
        {body()}
      </ScrollView>

      {canUseRoutines ? (
        <RoutineCard
          visible={card.open}
          mode={card.mode}
          type={card.type}
          routine={card.routine}
          onClose={() => setCard((current) => ({ ...current, open: false }))}
          onEdit={() => setCard((current) => ({ ...current, mode: 'edit' }))}
          onSubmit={submit}
          onDelete={(routine) => remove.mutateAsync(routine.id).then(() => undefined)}
        />
      ) : null}
    </AppPage>
  );
}

function LockedPanel() {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  return (
    <Animated.View entering={FadeInDown.duration(340)} style={[styles.surface, styles.locked]}>
      <View style={styles.lockedIcon}>
        <Icon ios="lock" android="lock" size={28} color={light ? '#7c3aed' : '#c4b5fd'} />
      </View>
      <Text style={styles.lockedTitle} accessibilityRole="header">
        {ROUTINES_LOCKED_TITLE}
      </Text>
      <Text style={styles.lockedBody}>{ROUTINES_LOCKED_BODY}</Text>
      <Text style={styles.lockedHint}>{ROUTINES_LOCKED_HINT}</Text>
    </Animated.View>
  );
}

/** One cadence. On a phone it starts folded to its title and count. */
/** How long a column takes to fold open or shut. */
const FOLD_MS = 320;
/** An open column is at least 224 tall: its 71 of header and this much body. */
const BODY_MIN_HEIGHT = 153;

function RoutineColumn({
  column,
  index,
  routines,
  emptyMessage,
  onSelect,
  swipe,
}: {
  column: ColumnProps;
  index: number;
  routines: Routine[];
  emptyMessage: string;
  onSelect: (routine: Routine) => void;
  swipe: RowSwipe;
}) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  const [collapsed, setCollapsed] = useState(true);
  const tone = ROUTINE_COLUMN_TONE[column.tone];
  const reduceMotion = useReducedMotion();

  // The body grows open from the header and folds back into it: its height
  // follows the content's measured height, so the columns below glide along
  // instead of jumping. It is only rendered while open or folding away.
  const [isBodyShown, setBodyShown] = useState(false);
  const progress = useSharedValue(0);
  const bodyHeight = useSharedValue(0);
  const toggle = () => {
    const opening = collapsed;
    setCollapsed(!opening);
    if (opening) setBodyShown(true);
    progress.set(
      withTiming(
        opening ? 1 : 0,
        { duration: reduceMotion ? 0 : FOLD_MS, easing: Easing.inOut(Easing.cubic) },
        (finished) => {
          if (finished && !opening) scheduleOnRN(setBodyShown, false);
        }
      )
    );
  };
  const bodyStyle = useAnimatedStyle(() => ({
    height: bodyHeight.get() * progress.get(),
    opacity: progress.get(),
  }));

  return (
    <Animated.View entering={listItemEntering(index)} style={[styles.surface, styles.column]}>
      <View style={styles.columnHeader}>
        <Pressable
          onPress={toggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: !collapsed }}
          accessibilityLabel={`${column.label} Routines, ${routines.length} routines`}
          style={({ pressed }) => [styles.toggle, pressed && styles.togglePressed]}>
          <Text style={styles.columnTitle}>{column.label} Routines</Text>
          {collapsed ? (
            <Text
              style={[
                styles.count,
                light
                  ? { borderColor: tone.color }
                  : { borderColor: tone.light, color: tone.light },
              ]}>
              {routines.length}
            </Text>
          ) : null}
          <Animated.View
            style={{
              transform: [{ rotate: collapsed ? '-90deg' : '0deg' }],
              transitionProperty: 'transform',
              transitionDuration: reduceMotion ? 0 : FOLD_MS,
              transitionTimingFunction: 'ease-in-out',
            }}>
            <Icon ios="chevron.down" android="expand_more" size={14} color={palette.text} />
          </Animated.View>
        </Pressable>
      </View>

      <Animated.View style={[styles.body, bodyStyle]}>
        {isBodyShown ? (
          <View
            style={styles.bodyContent}
            onLayout={(event) => bodyHeight.set(event.nativeEvent.layout.height)}>
            {routines.length === 0 ? (
              <View style={styles.empty}>
                <Icon
                  ios="calendar"
                  android="date_range"
                  size={46}
                  color={light ? 'rgba(15, 23, 42, 0.468)' : 'rgba(255, 255, 255, 0.55)'}
                />
                <Text style={styles.emptyMessage}>{emptyMessage}</Text>
              </View>
            ) : (
              <View style={styles.list}>
                {toRoutineRows(routines).map((row, rowIndex) => (
                  <RoutineItem
                    key={row.routine.id}
                    row={row}
                    index={rowIndex}
                    dayWidth={DAY_WIDTH[column.type] ?? 0}
                    fallbackTone={tone.color}
                    onPress={() => onSelect(row.routine)}
                    swipe={swipe}
                  />
                ))}
              </View>
            )}
          </View>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
}

/** The rows' swipe tools; one row open at a time. */
type RowSwipe = {
  openId: string | null;
  setOpenId: (update: (current: string | null) => string | null) => void;
  actionsFor: (routine: Routine) => SwipeAction[];
};

/** One line: when, then what, then whether it makes a task or a reminder. */
function RoutineItem({
  row,
  index,
  dayWidth,
  fallbackTone,
  onPress,
  swipe,
}: {
  row: RoutineRow;
  index: number;
  dayWidth: number;
  fallbackTone: string;
  onPress: () => void;
  swipe: RowSwipe;
}) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  const { routine, day, time } = row;
  const isOpen = swipe.openId === routine.id;
  const tone = routineRowTone(routine, fallbackTone);
  const remind = routine.reminderId ? describeRoutineRemind(routine) : '';

  return (
    <Animated.View entering={listItemEntering(index)}>
      <SwipeActions
        actions={swipe.actionsFor(routine)}
        open={isOpen}
        onOpenChange={(next) =>
          swipe.setOpenId((current) =>
            next ? routine.id : current === routine.id ? null : current
          )
        }>
        <Pressable
          // A tap on an open row only closes it.
          onPress={isOpen ? () => swipe.setOpenId(() => null) : onPress}
          accessibilityRole="button"
          accessibilityLabel={[day, time, routine.name, remind && `Reminder at ${remind}`]
            .filter(Boolean)
            .join(', ')}
          style={({ pressed }) => [
            styles.item,
            { borderLeftColor: tone },
            pressed && styles.itemPressed,
          ]}>
          {dayWidth ? (
            <Text style={[styles.when, { width: dayWidth, color: tone }]}>{day}</Text>
          ) : null}
          <Text style={[styles.when, styles.time, { color: tone }]}>{time}</Text>
          <Text style={styles.name} numberOfLines={1}>
            {routine.name}
          </Text>
          {routine.hasTask || remind ? (
            <View style={styles.icons}>
              {routine.hasTask ? (
                <Icon
                  ios="checklist"
                  android="checklist"
                  size={14}
                  color={
                    light
                      ? 'rgba(51, 65, 85, 0.72)'
                      : light
                        ? 'rgba(51, 65, 85, 0.72)'
                        : 'rgba(226, 232, 240, 0.72)'
                  }
                />
              ) : null}
              {remind ? (
                <Icon
                  ios="bell"
                  android="notifications"
                  size={14}
                  color={
                    light
                      ? 'rgba(51, 65, 85, 0.72)'
                      : light
                        ? 'rgba(51, 65, 85, 0.72)'
                        : 'rgba(226, 232, 240, 0.72)'
                  }
                />
              ) : null}
            </View>
          ) : null}
        </Pressable>
      </SwipeActions>
    </Animated.View>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    page: { padding: 16, gap: 12, paddingBottom: 32 },
    pageCentered: { flexGrow: 1, justifyContent: 'center' },
    message: {
      padding: 24,
      textAlign: 'center',
      fontFamily: fonts.regular,
      fontSize: 15,
      color: light ? 'rgba(51, 65, 85, 0.72)' : 'rgba(226, 232, 240, 0.72)',
    },
    error: { color: light ? '#dc2626' : '#f87171' },
    surface: {
      borderRadius: 16,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
      backgroundColor: light ? 'rgba(241, 245, 249, 0.72)' : 'rgba(24, 24, 27, 0.72)',
      boxShadow: light ? '0 6px 14px rgba(15, 23, 42, 0.07)' : '0 8px 18px rgba(0, 0, 0, 0.22)',
    },

    locked: { alignItems: 'center', gap: 12, paddingVertical: 32, paddingHorizontal: 28 },
    lockedIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(124, 58, 237, 0.28)',
    },
    lockedTitle: {
      fontFamily: fonts.bold,
      fontSize: 18.5,
      lineHeight: 24,
      color: light ? '#1e293b' : '#ffffff',
      textAlign: 'center',
    },
    lockedBody: {
      fontFamily: fonts.regular,
      fontSize: 14.5,
      lineHeight: 21.5,
      color: light ? 'rgba(51, 65, 85, 0.72)' : 'rgba(226, 232, 240, 0.72)',
      textAlign: 'center',
    },
    lockedHint: {
      marginTop: 8,
      fontFamily: fonts.regular,
      fontSize: 12.5,
      color: light ? 'rgba(15, 23, 42, 0.468)' : 'rgba(255, 255, 255, 0.55)',
      textAlign: 'center',
    },

    column: { overflow: 'hidden' },
    // Laid out at its full height out of the flow, so it can be measured while
    // the body around it is still folded.
    body: { overflow: 'hidden' },
    bodyContent: { position: 'absolute', top: 0, left: 0, right: 0, minHeight: BODY_MIN_HEIGHT },
    columnHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingTop: 16,
      paddingHorizontal: 16,
      paddingBottom: 16,
    },
    toggle: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 39,
      borderRadius: 10,
    },
    togglePressed: { opacity: 0.8 },
    columnTitle: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 16,
      color: light ? '#1e293b' : '#ffffff',
    },
    // At the right and one width, so the columns' counts line up.
    count: {
      minWidth: 38,
      borderWidth: 1.5,
      paddingVertical: 3,
      paddingHorizontal: 6,
      borderRadius: 999,
      textAlign: 'center',
      fontFamily: fonts.semibold,
      fontSize: 14,
      lineHeight: 18,
      fontVariant: ['tabular-nums'],
      color: palette.text,
    },

    empty: {
      minHeight: BODY_MIN_HEIGHT,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 16,
      paddingVertical: 24,
      paddingHorizontal: 16,
    },
    emptyMessage: { fontFamily: fonts.regular, fontSize: 15, color: palette.text },

    // Each routine a row of its own.
    list: { gap: 8, paddingHorizontal: 16, paddingBottom: 16 },
    item: {
      flexDirection: 'row',
      alignItems: 'baseline',
      paddingVertical: 15,
      paddingHorizontal: 16,
      borderRadius: 12,
      borderWidth: 1,
      borderLeftWidth: 3,
      borderColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.034)' : 'rgba(255, 255, 255, 0.04)',
    },
    itemPressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
    },
    when: {
      fontFamily: fonts.regular,
      fontSize: 13.5,
      fontVariant: ['tabular-nums'],
    },
    // Right-aligned so the minutes and AM/PM line up: "6:00 PM" under "12:00 PM".
    time: { width: 62, textAlign: 'right' },
    name: {
      flex: 1,
      minWidth: 0,
      paddingLeft: 13.5,
      fontFamily: fonts.regular,
      fontSize: 15,
      lineHeight: 19.5,
      color: palette.text,
    },
    icons: { flexDirection: 'row', gap: 6, marginLeft: 9.5, alignSelf: 'center' },
  });
};
