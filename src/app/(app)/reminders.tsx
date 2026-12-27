import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  SectionList,
  StyleSheet,
  View,
} from 'react-native';

import { Pressable } from '@/components/Pressable';
import { AppPage } from '@/components/app/AppPage';
import { SwipeActions, rowToolActions } from '@/components/app/SwipeActions';
import {
  HeaderAddButton,
  SearchField,
  SelectField,
  type SelectOption,
} from '@/components/app/HeaderControls';
import {
  ReminderCard,
  confirmDeleteReminder,
  type ReminderCardMode,
} from '@/components/reminders/ReminderCard';
import { ReminderRow } from '@/components/reminders/ReminderRow';
import { Icon, Text } from '@/components/ui';
import { useDeleteReminder, useReminderList, useSaveReminder } from '@/lib/queries';
import { useHistoryNote } from '@/lib/recordHistory';
import {
  REMINDER_STATUS_COLORS,
  formatDueDateLine,
  getReminderStatus,
  parseReminderTime,
  reminderMatchesSearch,
  reminderValuesFromReminder,
  sortReminders,
  toReminderPayload,
  type ReminderFormValues,
} from '@/lib/reminders';
import { ReminderStatus, type Reminder, type ReminderStatusValue } from '@/lib/types';
import { usePullToRefresh } from '@/lib/usePullToRefresh';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import { yearFilterOptions } from '@/lib/yearFilter';

/*
 * Reminders, after ksetaria-web's AllRemindersPage / ReminderShellLayout at
 * phone width:
 *  - the stacked header: search and a "+" to add, then month and year;
 *  - four stat cards, two by two, that count the month's reminders by status
 *    and filter the table (Upcoming to start with);
 *  - the reminders as cards under the day they remind (the web's table, made
 *    for a phone, as Daily Logs is): each shows its category, title, time,
 *    countdown and status, soonest first; a tap opens its details.
 */

type StatFilter = 'upcoming' | 'snooze' | 'sent' | 'all';

const STAT_CARDS: {
  id: StatFilter;
  label: string;
  status: ReminderStatusValue | null;
  ios: 'clock' | 'zzz' | 'checkmark.circle' | 'bell';
  android: 'schedule' | 'snooze' | 'check_circle' | 'notifications';
  iconBackground: string;
}[] = [
  {
    id: 'upcoming',
    label: 'Upcoming',
    status: ReminderStatus.Upcoming,
    ios: 'clock',
    android: 'schedule',
    iconBackground: 'rgba(37, 99, 235, 0.32)',
  },
  {
    id: 'snooze',
    label: 'Snooze',
    status: ReminderStatus.Snooze,
    ios: 'zzz',
    android: 'snooze',
    iconBackground: 'rgba(239, 68, 68, 0.28)',
  },
  {
    id: 'sent',
    label: 'Sent',
    status: ReminderStatus.Sent,
    ios: 'checkmark.circle',
    android: 'check_circle',
    iconBackground: 'rgba(148, 163, 184, 0.28)',
  },
  {
    id: 'all',
    label: 'All Statuses',
    status: null,
    ios: 'bell',
    android: 'notifications',
    iconBackground: 'rgba(124, 58, 237, 0.32)',
  },
];

const MONTH_FILTERS: SelectOption<number>[] = Array.from({ length: 12 }, (_, index) => ({
  value: index + 1,
  label: new Date(2000, index, 1).toLocaleDateString('en-US', { month: 'long' }),
}));

const CARD_CLOSED = { mode: null as ReminderCardMode | null, reminder: null as Reminder | null };

export { PageErrorScreen as ErrorBoundary } from '@/components/app/ErrorScreen';

export default function RemindersScreen() {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const today = new Date();
  const [month, setMonth] = useState(today.getMonth() + 1);
  const [year, setYear] = useState(today.getFullYear());
  const [search, setSearch] = useState('');
  const [statFilter, setStatFilter] = useState<StatFilter>('upcoming');
  const [card, setCard] = useState(CARD_CLOSED);
  // The one reminder whose swipe tools are open, if any.
  const [swipedId, setSwipedId] = useState<string | null>(null);

  const listQuery = useReminderList({ year, month });
  const pullToRefresh = usePullToRefresh(listQuery.refetch);
  const save = useSaveReminder();
  const remove = useDeleteReminder();

  // The month's reminders that match the search; the stat cards count these.
  const searched = useMemo(
    () =>
      (listQuery.data ?? []).filter(
        (reminder) => reminder.reminder.trim() && reminderMatchesSearch(reminder, search)
      ),
    [listQuery.data, search]
  );

  const counts = useMemo(() => {
    const byStatus = { upcoming: 0, snooze: 0, sent: 0, all: searched.length };
    for (const reminder of searched) {
      const status = getReminderStatus(reminder);
      if (status === ReminderStatus.Upcoming) byStatus.upcoming += 1;
      else if (status === ReminderStatus.Snooze) byStatus.snooze += 1;
      else byStatus.sent += 1;
    }
    return byStatus;
  }, [searched]);

  const activeCard = STAT_CARDS.find((stat) => stat.id === statFilter)!;
  const rows = useMemo(
    () =>
      sortReminders(searched, 'dueTime', 'asc').filter(
        (reminder) => activeCard.status == null || getReminderStatus(reminder) === activeCard.status
      ),
    [searched, activeCard.status]
  );

  // The list's cards in order, under a heading for each day they remind.
  const sections = useMemo(() => {
    const byDay: { key: string; data: Reminder[] }[] = [];
    for (const reminder of rows) {
      const date = parseReminderTime(reminder.remindAt);
      const key = date ? `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}` : '';
      const last = byDay.at(-1);
      if (last?.key === key) last.data.push(reminder);
      else byDay.push({ key, data: [reminder] });
    }
    return byDay;
  }, [rows]);
  const positions = useMemo(
    () => new Map(rows.map((reminder, index) => [reminder.id, index])),
    [rows]
  );

  // The month, or its first days, is older than the plan opens.
  const olderNote = useHistoryNote('Reminders', new Date(year, month - 1, 1));

  const emptyMessage = search.trim()
    ? 'No reminders match your search.'
    : searched.length === 0
      ? (olderNote ?? 'There are no reminders yet.')
      : `No ${activeCard.label.toLowerCase()} reminders.`;

  async function handleSubmit(values: ReminderFormValues) {
    const editing = card.mode === 'edit' ? card.reminder : null;
    await save.mutateAsync({
      id: editing?.id,
      payload: toReminderPayload(values, editing?.status),
    });
  }

  async function handleDuplicate(reminder: Reminder) {
    try {
      // A copy made as a new one is: upcoming, even when the original has gone.
      await save.mutateAsync({ payload: toReminderPayload(reminderValuesFromReminder(reminder)) });
    } catch (error) {
      Alert.alert(
        'Could not duplicate the reminder',
        error instanceof Error ? error.message : 'Please try again.'
      );
    }
  }

  function handleDelete(reminder: Reminder) {
    confirmDeleteReminder(reminder, () => {
      setCard(CARD_CLOSED);
      remove.mutate(reminder.id);
    });
  }

  return (
    <AppPage
      title="Reminders"
      headerControls={
        <>
          <SearchField value={search} onChangeText={setSearch} label="Search reminders" />
          <HeaderAddButton
            label="Reminder"
            onPress={() => setCard({ mode: 'add', reminder: null })}
          />
        </>
      }
      headerBelow={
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
      }>
      <View style={styles.body}>
        {listQuery.isError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {listQuery.error.message}
          </Text>
        ) : null}

        <View
          style={styles.stats}
          accessibilityRole="tablist"
          accessibilityLabel="Filter reminders by status">
          {STAT_CARDS.map((stat) => (
            <StatCard
              key={stat.id}
              stat={stat}
              value={counts[stat.id]}
              active={statFilter === stat.id}
              onPress={() => setStatFilter(stat.id)}
            />
          ))}
        </View>

        {listQuery.isPending ? (
          <View style={styles.message}>
            <ActivityIndicator color={palette.textMuted} />
            <Text style={styles.messageText}>Loading reminders...</Text>
          </View>
        ) : (
          <SectionList
            style={styles.flex}
            sections={sections}
            keyExtractor={(reminder) => reminder.id}
            renderSectionHeader={({ section }) => {
              const line = formatDueDateLine(section.data[0].remindAt);
              return (
                <Text
                  style={[styles.dayHeading, { color: dayToneColor(palette)[line.tone] }]}
                  accessibilityRole="header">
                  {line.text}
                </Text>
              );
            }}
            renderItem={({ item }) => {
              const isOpen = swipedId === item.id;
              return (
                // Swiped left, as in Daily Logs: edit, duplicate or delete.
                <SwipeActions
                  actions={rowToolActions({
                    onEdit: () => setCard({ mode: 'edit', reminder: item }),
                    onDuplicate: () => void handleDuplicate(item),
                    onDelete: () => handleDelete(item),
                  })}
                  open={isOpen}
                  onOpenChange={(next) =>
                    setSwipedId((current) =>
                      next ? item.id : current === item.id ? null : current
                    )
                  }>
                  <ReminderRow
                    reminder={item}
                    index={positions.get(item.id) ?? 0}
                    // A tap on an open row only closes it.
                    onPress={
                      isOpen
                        ? () => setSwipedId(null)
                        : () => setCard({ mode: 'view', reminder: item })
                    }
                  />
                </SwipeActions>
              );
            }}
            extraData={swipedId}
            onScrollBeginDrag={() => setSwipedId(null)}
            stickySectionHeadersEnabled={false}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <View style={styles.message}>
                <Text style={styles.messageText} accessibilityLiveRegion="polite">
                  {emptyMessage}
                </Text>
              </View>
            }
            ListFooterComponent={
              olderNote && searched.length > 0 ? (
                <Text style={styles.olderNote}>{olderNote}</Text>
              ) : undefined
            }
            refreshControl={<RefreshControl {...pullToRefresh} tintColor={palette.textMuted} />}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          />
        )}
      </View>

      <ReminderCard
        mode="view"
        visible={card.mode === 'view'}
        reminder={card.reminder}
        onClose={() => setCard(CARD_CLOSED)}
        onEdit={() => setCard((current) => ({ mode: 'edit', reminder: current.reminder }))}
        onDelete={() => card.reminder && handleDelete(card.reminder)}
      />
      <ReminderCard
        mode="add"
        visible={card.mode === 'add'}
        onClose={() => setCard(CARD_CLOSED)}
        onSubmit={handleSubmit}
      />
      <ReminderCard
        mode="edit"
        visible={card.mode === 'edit'}
        reminder={card.reminder}
        onClose={() => setCard(CARD_CLOSED)}
        onSubmit={handleSubmit}
        onDelete={() => card.reminder && handleDelete(card.reminder)}
      />
    </AppPage>
  );
}

function StatCard({
  stat,
  value,
  active,
  onPress,
}: {
  stat: (typeof STAT_CARDS)[number];
  value: number;
  active: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const palette = useTheme();
  // Each status in its own colour; All in the card title's violet.
  const accent =
    stat.status != null
      ? REMINDER_STATUS_COLORS[palette.name][stat.status]
      : palette.name === 'light'
        ? '#7c3aed'
        : '#c4b5fd';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={`${stat.label}: ${value}`}
      style={({ pressed }) => [
        styles.stat,
        pressed && styles.statPressed,
        active && {
          borderColor: `${accent}a6`,
          boxShadow: `0 0 18px ${accent}38, 0 8px 18px rgba(0, 0, 0, ${palette.name === 'light' ? 0.08 : 0.22})`,
        },
      ]}>
      <View style={[styles.statIcon, { backgroundColor: stat.iconBackground }]}>
        <Icon ios={stat.ios} android={stat.android} size={22} color={accent} />
      </View>
      <View style={styles.statContent}>
        <Text style={[styles.statValue, { color: accent }]}>{value}</Text>
        <Text style={[styles.statLabel, { color: accent }]} numberOfLines={1}>
          {stat.label}
        </Text>
      </View>
    </Pressable>
  );
}

/** A day heading's tone: today stands out, yesterday is overdue. */
const dayToneColor = (palette: Palette) => ({
  today: palette.name === 'light' ? '#ea580c' : '#fb923c',
  yesterday: REMINDER_STATUS_COLORS[palette.name][ReminderStatus.Snooze],
  muted: palette.textMuted,
});

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    flex: { flex: 1 },
    filterRow: { flexDirection: 'row', gap: 6 },
    body: { flex: 1, padding: 16, gap: 12 },
    error: { fontFamily: fonts.regular, fontSize: 13, color: light ? '#dc2626' : '#fca5a5' },
    stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    stat: {
      flexBasis: '47%',
      flexGrow: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 13,
      paddingHorizontal: 14,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
      backgroundColor: light ? 'rgba(241, 245, 249, 0.72)' : 'rgba(24, 24, 27, 0.72)',
    },
    statPressed: { backgroundColor: 'rgba(36, 36, 42, 0.86)' },
    statIcon: {
      width: 44,
      height: 44,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statContent: { flex: 1, minWidth: 0 },
    statValue: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 25, letterSpacing: -0.4 },
    statLabel: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 16, marginTop: 3 },
    list: { gap: 8, paddingBottom: 96 },
    dayHeading: {
      marginTop: 6,
      marginBottom: 2,
      marginLeft: 2,
      fontFamily: fonts.semibold,
      fontSize: 13,
      letterSpacing: 0.3,
    },
    message: { alignItems: 'center', gap: 10, paddingVertical: 36, paddingHorizontal: 16 },
    olderNote: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 19,
      color: light ? 'rgba(51, 65, 85, 0.78)' : 'rgba(226, 232, 240, 0.78)',
      textAlign: 'center',
      paddingVertical: 14,
      paddingHorizontal: 16,
    },
    messageText: {
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 21,
      color: light ? 'rgba(51, 65, 85, 0.78)' : 'rgba(226, 232, 240, 0.78)',
      textAlign: 'center',
    },
  });
};
