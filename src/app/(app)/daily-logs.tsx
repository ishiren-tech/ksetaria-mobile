import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  SectionList,
  StyleSheet,
  View,
} from 'react-native';

import { AppPage } from '@/components/app/AppPage';
import type { SwipeAction } from '@/components/app/SwipeActions';
import {
  HeaderAddButton,
  SearchField,
  SelectField,
  type SelectOption,
} from '@/components/app/HeaderControls';
import {
  DailyLogCard,
  confirmDeleteDailyLog,
  type DailyLogCardMode,
} from '@/components/dailyLogs/DailyLogCard';
import {
  DailyLogDragGhost,
  DraggableDailyLogRow,
  useDailyLogDateDrag,
} from '@/components/dailyLogs/useDailyLogDateDrag';
import { Icon, Text } from '@/components/ui';
import {
  PRIORITY_OPTIONS,
  PriorityLabel,
  STATUS_OPTIONS,
  StatusLabel,
  compareDailyLogs,
  dailyLogMatchesSearch,
  formatDueDateLine,
  movedToDatePayload,
  toPayload,
  type DailyLogFormValues,
} from '@/lib/dailyLogs';
import { useDailyLogList, useDeleteDailyLog, useSaveDailyLog } from '@/lib/queries';
import type { DailyLog, DailyLogCategory } from '@/lib/types';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * Daily Logs, after ksetaria-web's AllDailyLogPage / DailyLogShellLayout at
 * phone width:
 *  - the stacked header: search and a "+" to add, then category, status and
 *    priority, then month and year;
 *  - the logs as cards under their date (the web's table, made for a phone):
 *    each shows its category icon, task, status and priority, and a tap
 *    opens Task Details;
 *  - "Deleted" in the status list swaps in the logs that were deleted, read
 *    only; and while searching, every month is searched, not just one;
 *  - a log held for a moment can be dragged onto another date to move it
 *    there, as on the web (useDailyLogDateDrag).
 */

type CategoryFilter = 'all' | 'work' | 'school' | 'personal';
type StatusFilter = 'all' | 'deleted' | `${number}`;
type PriorityFilter = 'all' | 'none' | `${number}`;

const CATEGORY_FILTERS: (SelectOption<CategoryFilter> & {
  category: DailyLogCategory | null;
})[] = [
  { value: 'all', label: 'All Categories', category: null },
  { value: 'work', label: 'Work', category: 'work_tasks' },
  { value: 'school', label: 'School', category: 'school_tasks' },
  { value: 'personal', label: 'Personal', category: 'personal_tasks' },
];

const STATUS_FILTERS: SelectOption<StatusFilter>[] = [
  { value: 'all', label: 'All Statuses' },
  ...STATUS_OPTIONS.map((value) => ({
    value: `${value}` as const,
    label: StatusLabel[value],
  })),
  { value: 'deleted', label: 'Deleted', dividerBefore: true },
];

const PRIORITY_FILTERS: SelectOption<PriorityFilter>[] = [
  { value: 'all', label: 'All Priorities' },
  ...PRIORITY_OPTIONS.map((value) => ({
    value: `${value}` as const,
    label: PriorityLabel[value],
  })),
  { value: 'none', label: 'No priority', dividerBefore: true },
];

const MONTH_FILTERS: SelectOption<number>[] = Array.from({ length: 12 }, (_, index) => ({
  value: index + 1,
  label: new Date(2000, index, 1).toLocaleDateString('en-US', {
    month: 'long',
  }),
}));

/** This year and the few around it, as the web's year filter offers. */
function yearFilters(): SelectOption<number>[] {
  const current = new Date().getFullYear();
  return Array.from({ length: 7 }, (_, index) => current - 5 + index).map((year) => ({
    value: year,
    label: String(year),
  }));
}

const CARD_CLOSED = {
  mode: null as DailyLogCardMode | null,
  log: null as DailyLog | null,
};

export default function DailyLogsScreen() {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const today = new Date();
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [year, setYear] = useState(today.getFullYear());
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [card, setCard] = useState(CARD_CLOSED);
  // Logs dropped on another date, shown there while the move saves.
  const [moves, setMoves] = useState<Record<string, string>>({});
  const isMoving = Object.keys(moves).length > 0;
  // The one log whose swipe actions are open, if any.
  const [swipedId, setSwipedId] = useState<string | null>(null);

  const category =
    CATEGORY_FILTERS.find((filter) => filter.value === categoryFilter)?.category ?? null;
  const isSearching = search.trim().length > 0;
  const isDeletedView = statusFilter === 'deleted';

  const listQuery = useDailyLogList({
    category,
    year: isSearching ? null : year,
    month: isSearching ? null : month,
    deleted: isDeletedView,
  });
  const save = useSaveDailyLog();
  const remove = useDeleteDailyLog();

  const sourceRows = useMemo(() => {
    const logs = listQuery.data ?? [];
    if (!isMoving) return logs;
    return logs
      .map((log) => (moves[log.id] ? { ...log, date: moves[log.id] } : log))
      .sort(compareDailyLogs);
  }, [listQuery.data, moves, isMoving]);
  const rows = useMemo(
    () =>
      sourceRows.filter((log) => {
        if (!isDeletedView && statusFilter !== 'all' && log.status !== Number(statusFilter))
          return false;
        if (priorityFilter === 'none' && Number(log.priority) > 0) return false;
        if (
          priorityFilter !== 'all' &&
          priorityFilter !== 'none' &&
          Number(log.priority) !== Number(priorityFilter)
        ) {
          return false;
        }
        return dailyLogMatchesSearch(log, search);
      }),
    [sourceRows, isDeletedView, statusFilter, priorityFilter, search]
  );

  const isNarrowed = (!isDeletedView && statusFilter !== 'all') || priorityFilter !== 'all';
  const emptyMessage = isSearching
    ? 'No tasks match your search.'
    : isNarrowed && sourceRows.length > 0
      ? 'No tasks match these filters.'
      : isDeletedView
        ? 'There are no deleted logs.'
        : 'There are no tasks yet.';

  // Where each log sits in the whole list, for the order they slide in.
  const positions = useMemo(() => new Map(rows.map((log, index) => [log.id, index])), [rows]);

  // One heading per date, in the list's own order.
  const sections = useMemo(() => {
    const byDate: { title: string; key: string; data: DailyLog[] }[] = [];
    for (const log of rows) {
      const last = byDate.at(-1);
      if (last?.key === log.date) last.data.push(log);
      else
        byDate.push({
          key: log.date,
          title: formatDueDateLine(log.date),
          data: [log],
        });
    }
    return byDate;
  }, [rows]);

  async function handleSubmit(values: DailyLogFormValues) {
    await save.mutateAsync({
      id: card.mode === 'edit' ? card.log?.id : undefined,
      payload: toPayload(values),
    });
  }

  // Moved at once, put back if the save fails, as the web does.
  async function handleDropDate(log: DailyLog, date: string) {
    setMoves((current) => ({ ...current, [log.id]: date }));
    try {
      await save.mutateAsync({
        id: log.id,
        payload: movedToDatePayload(log, date),
      });
    } catch (error) {
      Alert.alert(
        'Could not move the task',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setMoves(({ [log.id]: _moved, ...rest }) => rest);
    }
  }

  const drag = useDailyLogDateDrag({
    // Deleted logs are read only; one move saves at a time.
    enabled: !isDeletedView && !isMoving,
    onDropDate: (log, date) => void handleDropDate(log, date),
  });
  const { attachArea, attachList, listProps, registerDate, dropDate, draggingId } = drag;

  async function handleDuplicate(log: DailyLog) {
    try {
      await save.mutateAsync({ payload: movedToDatePayload(log, log.date) });
    } catch (error) {
      Alert.alert(
        'Could not duplicate the task',
        error instanceof Error ? error.message : 'Please try again.'
      );
    }
  }

  /** Swiped left, as in Notes: edit, duplicate or delete without opening the log. */
  function swipeActions(log: DailyLog): SwipeAction[] {
    return [
      {
        key: 'edit',
        label: 'Edit',
        ios: 'pencil',
        android: 'edit',
        color: '#a1a1aa',
        onPress: () => setCard({ mode: 'edit', log }),
      },
      {
        key: 'duplicate',
        label: 'Duplicate',
        ios: 'plus.square.on.square',
        android: 'content_copy',
        color: '#38bdf8',
        onPress: () => void handleDuplicate(log),
      },
      {
        key: 'delete',
        label: 'Delete',
        ios: 'trash.fill',
        android: 'delete',
        color: '#f87171',
        onPress: () => handleDelete(log),
      },
    ];
  }

  function handleDelete(log: DailyLog) {
    confirmDeleteDailyLog(() => {
      setCard(CARD_CLOSED);
      remove.mutate(log.id);
    });
  }

  return (
    <AppPage
      title="Daily Logs"
      headerControls={
        <>
          <SearchField value={search} onChangeText={setSearch} label="Search daily logs" />
          <HeaderAddButton label="Task" onPress={() => setCard({ mode: 'add', log: null })} />
        </>
      }
      headerBelow={
        <>
          <View style={styles.filterRow}>
            <SelectField
              style={styles.flex}
              value={month}
              options={MONTH_FILTERS}
              onChange={setMonth}
              accessibilityLabel="Filter by month"
            />
            <SelectField
              style={styles.flex}
              value={year}
              options={yearFilters()}
              onChange={setYear}
              accessibilityLabel="Filter by year"
            />
          </View>
          <View style={styles.filterRow}>
            <SelectField
              style={styles.flex}
              value={categoryFilter}
              options={CATEGORY_FILTERS}
              onChange={setCategoryFilter}
              accessibilityLabel="Filter by category"
            />
            <SelectField
              style={styles.flex}
              value={statusFilter}
              options={STATUS_FILTERS}
              onChange={setStatusFilter}
              accessibilityLabel="Filter by status"
            />
            <SelectField
              style={styles.flex}
              value={priorityFilter}
              options={PRIORITY_FILTERS}
              onChange={setPriorityFilter}
              accessibilityLabel="Filter by priority"
            />
          </View>
        </>
      }>
      <View style={styles.body}>
        {listQuery.isError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {listQuery.error.message}
          </Text>
        ) : null}

        {listQuery.isPending ? (
          <View style={styles.loading}>
            <ActivityIndicator color={palette.textMuted} />
            <Text style={styles.loadingText}>Loading daily logs...</Text>
          </View>
        ) : (
          <View ref={attachArea} style={styles.flex}>
            <SectionList
              ref={attachList}
              {...listProps}
              // Scrolling closes an open row, as in Notes.
              onScrollBeginDrag={() => setSwipedId(null)}
              sections={sections}
              extraData={[draggingId, dropDate, isDeletedView, isMoving, swipedId]}
              keyExtractor={(log) => log.id}
              renderSectionHeader={({ section }) => (
                <View ref={registerDate(section.key)} style={styles.dateHeadingRow}>
                  <Text style={styles.dateHeading} accessibilityRole="header">
                    {section.title}
                  </Text>
                </View>
              )}
              renderItem={({ item }) => (
                <DraggableDailyLogRow
                  log={item}
                  index={positions.get(item.id) ?? 0}
                  drag={drag}
                  // Deleted logs are read only, as on the web.
                  onPress={isDeletedView ? undefined : () => setCard({ mode: 'view', log: item })}
                  swipe={
                    isDeletedView || isMoving
                      ? undefined
                      : {
                          actions: swipeActions(item),
                          open: swipedId === item.id,
                          onOpenChange: (open) =>
                            setSwipedId((current) =>
                              open ? item.id : current === item.id ? null : current
                            ),
                        }
                  }
                />
              )}
              stickySectionHeadersEnabled={false}
              contentContainerStyle={styles.list}
              ListEmptyComponent={<EmptyState message={emptyMessage} />}
              refreshControl={
                <RefreshControl
                  refreshing={listQuery.isRefetching}
                  onRefresh={() => void listQuery.refetch()}
                  tintColor={palette.textMuted}
                />
              }
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            />
            <DailyLogDragGhost drag={drag} />
          </View>
        )}
      </View>

      <DailyLogCard
        mode="view"
        visible={card.mode === 'view'}
        log={card.log}
        onClose={() => setCard(CARD_CLOSED)}
        onEdit={() => setCard((current) => ({ mode: 'edit', log: current.log }))}
        onDelete={() => card.log && handleDelete(card.log)}
      />
      <DailyLogCard
        mode="add"
        visible={card.mode === 'add'}
        defaultCategory={category ?? 'work_tasks'}
        onClose={() => setCard(CARD_CLOSED)}
        onSubmit={handleSubmit}
      />
      <DailyLogCard
        mode="edit"
        visible={card.mode === 'edit'}
        log={card.log}
        onClose={() => setCard(CARD_CLOSED)}
        onSubmit={handleSubmit}
        onDelete={() => card.log && handleDelete(card.log)}
      />
    </AppPage>
  );
}

function EmptyState({ message }: { message: string }) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.empty}>
      <Icon
        ios="list.bullet.rectangle"
        android="playlist_remove"
        size={30}
        color={palette.textMuted}
      />
      <Text style={styles.emptyText} accessibilityRole="text" accessibilityLiveRegion="polite">
        {message}
      </Text>
    </View>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    flex: { flex: 1 },
    filterRow: { flexDirection: 'row', gap: 6 },
    body: { flex: 1, padding: 16, gap: 12 },
    error: { fontFamily: fonts.regular, fontSize: 13, color: light ? '#dc2626' : '#fca5a5' },
    list: { gap: 8, paddingBottom: 96 },
    // The heading's row takes drops for its date too; only its logs light up.
    dateHeadingRow: {
      marginTop: 4,
      marginBottom: -4,
      paddingVertical: 6,
      paddingHorizontal: 2,
      borderRadius: 8,
    },
    dateHeading: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      letterSpacing: 0.3,
      color: light ? 'rgba(51, 65, 85, 0.72)' : 'rgba(226, 232, 240, 0.72)',
    },
    loading: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      paddingVertical: 64,
    },
    loadingText: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: light ? 'rgba(15, 23, 42, 0.612)' : 'rgba(241, 245, 249, 0.72)',
    },
    empty: {
      alignItems: 'center',
      gap: 10,
      paddingVertical: 36,
      paddingHorizontal: 16,
    },
    emptyText: {
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 21,
      color: palette.textMuted,
      textAlign: 'center',
    },
  });
};
