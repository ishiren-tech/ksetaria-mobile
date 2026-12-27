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
import { rowToolActions, type SwipeAction } from '@/components/app/SwipeActions';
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
  DAILY_LOG_GAP,
  DailyLogDragGhost,
  DailyLogSlide,
  DraggableDailyLogRow,
  useDailyLogDrag,
} from '@/components/dailyLogs/useDailyLogDrag';
import { Icon, Text } from '@/components/ui';
import {
  PRIORITY_OPTIONS,
  PriorityLabel,
  STATUS_OPTIONS,
  StatusLabel,
  dailyLogMatchesSearch,
  duplicatePayload,
  formValuesFromLog,
  formatDueDateLine,
  moveDailyLogInList,
  toPayload,
  type DailyLogDrop,
  type DailyLogFormValues,
} from '@/lib/dailyLogs';
import {
  useDailyLogList,
  useDeleteDailyLog,
  useMoveDailyLog,
  useSaveDailyLog,
} from '@/lib/queries';
import { useHistoryNote } from '@/lib/recordHistory';
import {
  TaskStatus,
  type DailyLog,
  type DailyLogCategory,
  type TaskStatusValue,
} from '@/lib/types';
import { usePullToRefresh } from '@/lib/usePullToRefresh';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import { yearFilterOptions } from '@/lib/yearFilter';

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
 *  - a log held for a moment can be dragged to another place in its date's
 *    list, or in another date's (useDailyLogDrag);
 *  - swiped left, a log can be given another status, edited, duplicated or
 *    deleted without opening it.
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

/** The status button of a swiped log: its current status, in the status's colour. */
const STATUS_ICON: Record<TaskStatusValue, Pick<SwipeAction, 'ios' | 'android'>> = {
  [TaskStatus.NotStarted]: { ios: 'circle', android: 'radio_button_unchecked' },
  [TaskStatus.InProgress]: { ios: 'circle.lefthalf.filled', android: 'contrast' },
  [TaskStatus.Done]: { ios: 'checkmark.circle.fill', android: 'check_circle' },
  [TaskStatus.Blocked]: { ios: 'nosign', android: 'block' },
};

const CARD_CLOSED = {
  mode: null as DailyLogCardMode | null,
  log: null as DailyLog | null,
};

export { PageErrorScreen as ErrorBoundary } from '@/components/app/ErrorScreen';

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
  // The log just dropped somewhere, shown there while the move saves.
  const [moving, setMoving] = useState<{ id: string; drop: DailyLogDrop } | null>(null);
  const isMoving = moving != null;
  // Statuses just chosen on a swiped log, by log, shown while they save.
  const [newStatuses, setNewStatuses] = useState<Record<string, TaskStatusValue>>({});
  const isSavingStatus = Object.keys(newStatuses).length > 0;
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
  const pullToRefresh = usePullToRefresh(listQuery.refetch);
  const save = useSaveDailyLog();
  const move = useMoveDailyLog();
  const remove = useDeleteDailyLog();

  const sourceRows = useMemo(() => {
    const logs = (listQuery.data ?? []).map((log) =>
      newStatuses[log.id] ? { ...log, status: newStatuses[log.id] } : log
    );
    return (moving && moveDailyLogInList(logs, moving.id, moving.drop)) ?? logs;
  }, [listQuery.data, moving, newStatuses]);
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

  // The month, or its first days, is older than the plan opens.
  const olderNote = useHistoryNote(
    isDeletedView ? 'Deleted logs' : 'Tasks',
    new Date(year, month - 1, 1)
  );

  const isNarrowed = (!isDeletedView && statusFilter !== 'all') || priorityFilter !== 'all';
  const emptyMessage = isSearching
    ? 'No tasks match your search.'
    : isNarrowed && sourceRows.length > 0
      ? 'No tasks match these filters.'
      : (olderNote ?? (isDeletedView ? 'There are no deleted logs.' : 'There are no tasks yet.'));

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
  async function handleDrop(log: DailyLog, drop: DailyLogDrop) {
    setMoving({ id: log.id, drop });
    try {
      await move.mutateAsync({ id: log.id, drop });
    } catch (error) {
      Alert.alert(
        'Could not move the task',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setMoving(null);
    }
  }

  const drag = useDailyLogDrag({
    // Deleted logs are read only; one move saves at a time, and never beside a
    // status, which saves the log's date with it.
    enabled: !isDeletedView && !isMoving && !isSavingStatus,
    rows,
    onDrop: (log, drop) => void handleDrop(log, drop),
  });
  const { attachArea, attachList, listProps, registerDate, drop, draggingId } = drag;

  async function handleDuplicate(log: DailyLog) {
    try {
      await save.mutateAsync({ payload: duplicatePayload(log) });
    } catch (error) {
      Alert.alert(
        'Could not duplicate the task',
        error instanceof Error ? error.message : 'Please try again.'
      );
    }
  }

  // Changed at once, put back if the save fails.
  async function handleStatus(log: DailyLog, status: TaskStatusValue) {
    setNewStatuses((current) => ({ ...current, [log.id]: status }));
    try {
      await save.mutateAsync({
        id: log.id,
        payload: toPayload({ ...formValuesFromLog(log), status }),
      });
    } catch (error) {
      Alert.alert(
        'Could not change the status',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setNewStatuses((current) => {
        // Chosen again meanwhile: that save clears it.
        if (current[log.id] !== status) return current;
        const { [log.id]: _saved, ...rest } = current;
        return rest;
      });
    }
  }

  /** Swiped left: change the status, edit, duplicate or delete without opening the log. */
  function swipeActions(log: DailyLog): SwipeAction[] {
    return [
      {
        key: 'status',
        label: `Status: ${StatusLabel[log.status]}`,
        ...STATUS_ICON[log.status],
        color: palette.status[log.status],
        menu: {
          value: log.status,
          options: STATUS_OPTIONS.map((value) => ({
            value,
            label: StatusLabel[value],
            color: palette.status[value],
          })),
          onChange: (value) => void handleStatus(log, value as TaskStatusValue),
        },
      },
      ...rowToolActions({
        onEdit: () => setCard({ mode: 'edit', log }),
        onDuplicate: () => void handleDuplicate(log),
        onDelete: () => handleDelete(log),
      }),
    ];
  }

  function handleDelete(log: DailyLog) {
    confirmDeleteDailyLog(log, () => {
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
              options={yearFilterOptions(today)}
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
              extraData={[draggingId, drop, isDeletedView, isMoving, swipedId]}
              keyExtractor={(log) => log.id}
              renderSectionHeader={({ section }) => (
                <View ref={registerDate(section.key)} style={styles.dateHeadingRow}>
                  <DailyLogSlide drag={drag} by={drag.slideOf(section.key)}>
                    <Text style={styles.dateHeading} accessibilityRole="header">
                      {section.title}
                    </Text>
                  </DailyLogSlide>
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
              ListFooterComponent={
                olderNote && !isSearching && rows.length > 0 ? (
                  <Text style={styles.olderNote}>{olderNote}</Text>
                ) : undefined
              }
              refreshControl={<RefreshControl {...pullToRefresh} tintColor={palette.textMuted} />}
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
    list: { gap: DAILY_LOG_GAP, paddingBottom: 96 },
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
    olderNote: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 19,
      color: palette.textMuted,
      textAlign: 'center',
      paddingVertical: 14,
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
