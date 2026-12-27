import { BlurView } from 'expo-blur';
import { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { Pressable } from '@/components/Pressable';
import { AppPage } from '@/components/app/AppPage';
import { HeaderAddButton, SelectField, type SelectOption } from '@/components/app/HeaderControls';
import { HolidayCard, type HolidayCardMode } from '@/components/calendar/HolidayCard';
import { DailyLogRow } from '@/components/dailyLogs/DailyLogRow';
import { ReminderRow } from '@/components/reminders/ReminderRow';
import { Icon, Text } from '@/components/ui';
import type { CustomHolidayPayload } from '@/lib/api';
import {
  ADD_HOLIDAY_BUTTON_LABEL,
  CALENDAR_WEEKDAY_LABELS,
  buildDayAccessibilityLabel,
  buildMonthGrid,
  clampSelectedDateToMonth,
  customHolidaysToDateMap,
  emptyRemindersMessage,
  emptyTasksMessage,
  findCustomHolidayOnDate,
  formatCustomHolidayName,
  formatMonthTitle,
  formatSelectedDayLabel,
  getHolidaysInYear,
  getUpcomingHolidaysInYear,
  groupRemindersByDateKey,
  groupTasksByDateKey,
  holidayYearsForCalendar,
  isSameDay,
  isWeekend,
  normalizeCustomHolidays,
  parseDateKey,
  toDateKey,
  type CalendarCell,
  type HolidayRow,
  type VisibleMonth,
} from '@/lib/calendar';
import { HOLIDAY_FETCH_ERROR_MESSAGE } from '@/lib/holidays';
import {
  useCustomHolidays,
  useDailyLogMonths,
  useDeleteCustomHoliday,
  usePublicHolidays,
  useReminderList,
  useSaveCustomHoliday,
} from '@/lib/queries';
import { useHistoryNote } from '@/lib/recordHistory';
import type { CustomHoliday } from '@/lib/types';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import { firstFilterYear, lastFilterYear, yearFilterOptions } from '@/lib/yearFilter';

/*
 * Calendar, after ksetaria-web's CalendarPage at phone width (shared and
 * noir calendar.css, max-width 1180px): "+ Holiday" in the header with month
 * and year under it; a square month card with the selected day, its tags and
 * the arrows; a button that opens the selected day's tasks and reminders;
 * then the year's holidays, upcoming or all. Holidays of your own are white,
 * public ones red; tapping one of yours opens it.
 */

const MONTH_OPTIONS: SelectOption<number>[] = Array.from({ length: 12 }, (_, index) => ({
  value: index,
  label: new Date(2000, index, 1).toLocaleDateString(undefined, { month: 'long' }),
}));

type HolidayTab = 'upcoming' | 'all';
const HOLIDAY_TABS: { id: HolidayTab; label: string }[] = [
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'all', label: 'All' },
];

/** The calendar's tones: Noir's, or Blanc's (refinements/surfaces.css .calendar-grid). */
const calendarTones = (palette: Palette) =>
  palette.name === 'light'
    ? {
        WEEKEND_ORANGE: '#c2410c',
        VIOLET: '#6d28d9',
        MUTED: palette.textMuted,
        SLATE: '#64748b',
      }
    : {
        WEEKEND_ORANGE: 'rgba(251, 146, 60, 0.92)',
        VIOLET: '#c4b5fd',
        MUTED: 'rgba(226, 232, 240, 0.72)',
        SLATE: 'rgba(148, 163, 184, 0.92)',
      };

export { PageErrorScreen as ErrorBoundary } from '@/components/app/ErrorScreen';

export default function CalendarScreen() {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [today] = useState(() => new Date());
  const [visible, setVisible] = useState<VisibleMonth>({
    year: today.getFullYear(),
    month: today.getMonth(),
  });
  const [selectedDate, setSelectedDate] = useState(today);
  const [holidayTab, setHolidayTab] = useState<HolidayTab>('upcoming');
  const [agendaOpen, setAgendaOpen] = useState(false);
  // The card keeps its mode and holiday while it fades out; only `cardOpen` changes.
  const [cardOpen, setCardOpen] = useState(false);
  const [cardMode, setCardMode] = useState<HolidayCardMode>('create');
  const [cardEntry, setCardEntry] = useState<CustomHoliday | null>(null);

  const publicQuery = usePublicHolidays(
    holidayYearsForCalendar(visible.year, visible.month, today)
  );
  const customQuery = useCustomHolidays(visible.year);
  const remindersQuery = useReminderList({ year: visible.year, month: visible.month + 1 });
  const [tasksQuery] = useDailyLogMonths([{ year: visible.year, month: visible.month + 1 }]);
  const saveHoliday = useSaveCustomHoliday();
  const deleteHoliday = useDeleteCustomHoliday();

  const customHolidays = useMemo(
    () => normalizeCustomHolidays(customQuery.data ?? []),
    [customQuery.data]
  );
  const customByDate = useMemo(() => customHolidaysToDateMap(customHolidays), [customHolidays]);
  const customDateKeys = useMemo(() => new Set(Object.keys(customByDate)), [customByDate]);
  const holidayByDate = useMemo(
    () => ({ ...(publicQuery.data ?? {}), ...customByDate }),
    [publicQuery.data, customByDate]
  );
  const weeks = useMemo(
    () => buildMonthGrid(visible.year, visible.month, today, holidayByDate, customDateKeys),
    [visible.year, visible.month, today, holidayByDate, customDateKeys]
  );
  const remindersByDate = useMemo(
    () => groupRemindersByDateKey(remindersQuery.data ?? []),
    [remindersQuery.data]
  );
  const tasksByDate = useMemo(() => groupTasksByDateKey(tasksQuery.data ?? []), [tasksQuery.data]);
  const holidays = useMemo(
    () =>
      holidayTab === 'all'
        ? getHolidaysInYear(holidayByDate, visible.year)
        : getUpcomingHolidaysInYear(holidayByDate, visible.year, today),
    [holidayTab, holidayByDate, visible.year, today]
  );

  const selectedKey = toDateKey(selectedDate);
  const selectedIsHoliday = Boolean(holidayByDate[selectedKey]);
  const dayTasks = tasksByDate[selectedKey] ?? [];
  const dayReminders = remindersByDate[selectedKey] ?? [];
  // Said instead of "No tasks" on a day older than the plan opens.
  const olderTasksNote = useHistoryNote('Tasks', selectedDate);
  const olderRemindersNote = useHistoryNote('Reminders', selectedDate);

  /** Paging months carries the selected day along, as the web clamps it. */
  function showMonth(next: VisibleMonth) {
    setVisible(next);
    setSelectedDate((current) => clampSelectedDateToMonth(current, next.year, next.month, today));
  }

  function shiftMonth(delta: number) {
    const next = new Date(visible.year, visible.month + delta, 1);
    showMonth({ year: next.getFullYear(), month: next.getMonth() });
  }

  function openCard(mode: HolidayCardMode, entry: CustomHoliday | null) {
    setCardMode(mode);
    setCardEntry(entry);
    setCardOpen(true);
  }

  function selectHoliday(dateKey: string) {
    const date = parseDateKey(dateKey);
    setSelectedDate(date);
    setVisible({ year: date.getFullYear(), month: date.getMonth() });
    const custom = findCustomHolidayOnDate(customHolidays, dateKey);
    if (custom) openCard('view', custom);
  }

  /** One of your own holidays is named for its day: "Trip Day 2". */
  function holidayName(holiday: HolidayRow) {
    const custom = customDateKeys.has(holiday.dateKey)
      ? findCustomHolidayOnDate(customHolidays, holiday.dateKey)
      : null;
    return custom ? formatCustomHolidayName(custom, holiday.dateKey) : holiday.name;
  }

  async function submitHoliday(payload: CustomHolidayPayload) {
    await saveHoliday.mutateAsync({
      id: cardMode === 'edit' ? cardEntry?.id : undefined,
      payload,
    });
  }

  return (
    <AppPage
      title="Calendar"
      headerControls={
        <View style={styles.headerEnd}>
          <HeaderAddButton
            label={ADD_HOLIDAY_BUTTON_LABEL}
            onPress={() => openCard('create', null)}
          />
        </View>
      }
      headerBelow={
        <View style={styles.filterRow}>
          <SelectField
            style={styles.flex}
            value={visible.month}
            options={MONTH_OPTIONS}
            onChange={(month) => showMonth({ ...visible, month })}
            accessibilityLabel="Month"
          />
          <SelectField
            style={styles.flex}
            value={visible.year}
            options={yearFilterOptions(today)}
            onChange={(year) => showMonth({ ...visible, year })}
            accessibilityLabel="Year"
          />
        </View>
      }>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        <Animated.View
          entering={FadeInDown.duration(340)}
          style={[styles.surface, styles.monthCard]}
          accessibilityLabel="Monthly calendar">
          <View style={styles.monthHeader}>
            <View style={styles.dayHeading}>
              <Text style={styles.dayLabel}>{formatSelectedDayLabel(selectedDate)}</Text>
              {isWeekend(selectedDate) ? (
                <Tag label="Weekend" tone="weekend" />
              ) : (
                <Tag label="Weekday" tone="weekday" />
              )}
              {selectedIsHoliday ? <Tag label="Holiday" tone="holiday" /> : null}
            </View>
            <View style={styles.nav}>
              <NavButton
                direction="left"
                // The arrows keep to the years the filter offers.
                disabled={visible.year <= firstFilterYear(today) && visible.month === 0}
                onPress={() => shiftMonth(-1)}
              />
              <NavButton
                direction="right"
                disabled={visible.year >= lastFilterYear(today) && visible.month === 11}
                onPress={() => shiftMonth(1)}
              />
            </View>
          </View>

          <Animated.View
            key={`${visible.year}-${visible.month}`}
            entering={FadeIn.duration(280)}
            style={styles.grid}
            accessibilityLabel={formatMonthTitle(visible.year, visible.month)}>
            <View style={styles.weekRow}>
              {CALENDAR_WEEKDAY_LABELS.map((label, index) => (
                <Text
                  key={label}
                  style={[styles.weekday, (index === 0 || index === 6) && styles.weekdayWeekend]}>
                  {label}
                </Text>
              ))}
            </View>
            {weeks.map((week) => (
              <View key={week[0].dateKey} style={[styles.weekRow, styles.week]}>
                {week.map((cell) => (
                  <DayCell
                    key={cell.dateKey}
                    cell={cell}
                    selected={isSameDay(cell.date, selectedDate)}
                    onPress={() => setSelectedDate(new Date(cell.date))}
                  />
                ))}
              </View>
            ))}
          </Animated.View>
        </Animated.View>

        <Pressable
          onPress={() => setAgendaOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityState={{ expanded: agendaOpen }}
          style={({ pressed }) => [styles.toggle, pressed && styles.togglePressed]}>
          {/* Frosted: the page blurred through a translucent gray. */}
          <BlurView style={StyleSheet.absoluteFill} intensity={24} tint={palette.blurTint} />
          <Text style={styles.toggleText}>
            {agendaOpen ? 'Hide Tasks & Reminders' : 'Show Tasks & Reminders'}
          </Text>
        </Pressable>

        {agendaOpen ? (
          <Animated.View
            entering={FadeInDown.duration(300)}
            accessibilityLabel={`Tasks and reminders in ${formatMonthTitle(visible.year, visible.month)}`}>
            <Animated.View key={selectedKey} entering={FadeIn.duration(260)} style={styles.agenda}>
              <AgendaGroup
                title="Tasks"
                emptyIcon={{ ios: 'text.badge.xmark', android: 'playlist_remove' }}
                emptyMessage={olderTasksNote ?? emptyTasksMessage(selectedDate, today)}>
                {dayTasks.map((task, index) => (
                  <DailyLogRow key={task.id} log={task} index={index} />
                ))}
              </AgendaGroup>
              <AgendaGroup
                title="Reminders"
                emptyIcon={{ ios: 'bell.slash', android: 'notifications_off' }}
                emptyMessage={olderRemindersNote ?? emptyRemindersMessage(selectedDate, today)}>
                {dayReminders.map((reminder, index) => (
                  <ReminderRow key={reminder.id} reminder={reminder} index={index} />
                ))}
              </AgendaGroup>
              {customQuery.isError ? (
                <Text style={styles.empty} accessibilityRole="alert">
                  {customQuery.error.message || 'Failed to load holidays.'}
                </Text>
              ) : null}
            </Animated.View>
          </Animated.View>
        ) : null}

        <Animated.View
          entering={FadeInDown.delay(140).duration(340)}
          style={[styles.surface, styles.holidayCard]}
          accessibilityLabel="Holidays">
          <Text style={styles.cardTitle}>Holidays</Text>
          <View style={styles.tabs} accessibilityRole="tablist">
            {HOLIDAY_TABS.map((tab) => {
              const active = holidayTab === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => setHolidayTab(tab.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={[styles.tab, active && styles.tabActive]}>
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <View key={holidayTab} style={styles.holidayList}>
            {publicQuery.isError ? (
              <Text style={styles.empty} accessibilityRole="alert">
                {HOLIDAY_FETCH_ERROR_MESSAGE}
              </Text>
            ) : holidays.length === 0 ? (
              <Text style={styles.empty}>
                {publicQuery.isPending
                  ? 'Loading holidays...'
                  : holidayTab === 'all'
                    ? `No public holidays in ${visible.year}.`
                    : `No upcoming public holidays in ${visible.year}.`}
              </Text>
            ) : (
              holidays.map((holiday, index) => (
                <HolidayItem
                  key={holiday.dateKey}
                  holiday={holiday}
                  index={index}
                  custom={customDateKeys.has(holiday.dateKey)}
                  name={holidayName(holiday)}
                  selected={holiday.dateKey === selectedKey}
                  onPress={() => selectHoliday(holiday.dateKey)}
                />
              ))
            )}
          </View>
        </Animated.View>
      </ScrollView>

      <HolidayCard
        mode={cardMode}
        visible={cardOpen}
        dateKey={selectedKey}
        entry={cardEntry}
        onClose={() => setCardOpen(false)}
        onEdit={() => setCardMode('edit')}
        onSubmit={submitHoliday}
        onDelete={(entry) => deleteHoliday.mutateAsync(entry.id).then(() => undefined)}
      />
    </AppPage>
  );
}

function Tag({ label, tone }: { label: string; tone: 'weekend' | 'weekday' | 'holiday' }) {
  const styles = useThemedStyles(makeStyles);
  return <Text style={[styles.tag, styles[`tag_${tone}`]]}>{label}</Text>;
}

function NavButton({
  direction,
  disabled = false,
  onPress,
}: {
  direction: 'left' | 'right';
  disabled?: boolean;
  onPress: () => void;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={direction === 'left' ? 'Previous month' : 'Next month'}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.navButton,
        pressed && styles.navButtonPressed,
        disabled && styles.navButtonDisabled,
      ]}>
      <Icon
        ios={direction === 'left' ? 'chevron.left' : 'chevron.right'}
        android={direction === 'left' ? 'chevron_left' : 'chevron_right'}
        size={15}
        color={palette.text}
      />
    </Pressable>
  );
}

function DayCell({
  cell,
  selected,
  onPress,
}: {
  cell: CalendarCell;
  selected: boolean;
  onPress: () => void;
}) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  const { WEEKEND_ORANGE, VIOLET } = calendarTones(palette);
  const numberColor =
    cell.isWeekend && !selected
      ? WEEKEND_ORANGE
      : cell.isToday
        ? VIOLET
        : cell.isCurrentMonth
          ? palette.text
          : light
            ? 'rgba(71, 85, 105, 0.6)'
            : 'rgba(148, 163, 184, 0.55)';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={buildDayAccessibilityLabel(cell)}
      style={({ pressed }) => [
        styles.day,
        !selected && cell.isHoliday && !cell.isCustomHoliday && styles.dayHoliday,
        !selected &&
          cell.isHoliday &&
          !cell.isCustomHoliday &&
          cell.isWeekend &&
          styles.dayHolidayWeekend,
        !selected && cell.isCustomHoliday && styles.dayCustom,
        pressed && !selected && styles.dayPressed,
        selected && styles.daySelected,
      ]}>
      <Text
        style={[styles.dayNumber, cell.isToday && styles.dayNumberToday, { color: numberColor }]}>
        {cell.day}
      </Text>
      {cell.isToday ? (
        <Text style={[styles.todayLabel, !cell.isCurrentMonth && styles.todayLabelOutside]}>
          Today
        </Text>
      ) : null}
    </Pressable>
  );
}

/** Tasks or Reminders for the selected day, in the rows of their own pages. */
function AgendaGroup({
  title,
  emptyIcon,
  emptyMessage,
  children,
}: {
  title: string;
  emptyIcon: Pick<Parameters<typeof Icon>[0], 'ios' | 'android'>;
  emptyMessage: string;
  children: ReactNode[];
}) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.group} accessibilityLabel={title}>
      <Text style={styles.groupTitle}>{title}</Text>
      {children.length > 0 ? (
        <View style={styles.groupList}>{children}</View>
      ) : (
        <View style={styles.emptyState}>
          <Icon
            {...emptyIcon}
            size={36}
            color={
              light
                ? 'rgba(51, 65, 85, 0.6)'
                : light
                  ? 'rgba(51, 65, 85, 0.6)'
                  : 'rgba(226, 232, 240, 0.52)'
            }
          />
          <Text style={styles.empty}>{emptyMessage}</Text>
        </View>
      )}
    </View>
  );
}

function HolidayItem({
  holiday,
  name,
  index,
  custom,
  selected,
  onPress,
}: {
  holiday: HolidayRow;
  name: string;
  index: number;
  custom: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 50 + 60).duration(280)}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${holiday.dateLabel}`}
        style={({ pressed }) => [
          styles.holidayItem,
          pressed && (custom ? styles.holidayItemCustomPressed : styles.holidayItemPressed),
          selected && (custom ? styles.holidayItemCustomSelected : styles.holidayItemSelected),
        ]}>
        <Text style={[styles.holidayName, custom && styles.holidayNameCustom]}>{name}</Text>
        <Text style={styles.holidayDate}>{holiday.dateLabel}</Text>
      </Pressable>
    </Animated.View>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  const { VIOLET, MUTED, SLATE } = calendarTones(palette);
  return StyleSheet.create({
    flex: { flex: 1 },
    headerEnd: { flex: 1, alignItems: 'flex-end' },
    filterRow: { flexDirection: 'row', gap: 6 },
    page: { padding: 16, gap: 13.5, paddingBottom: 32 },
    surface: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
      backgroundColor: light ? 'rgba(241, 245, 249, 0.72)' : 'rgba(24, 24, 27, 0.72)',
      boxShadow: light ? '0 6px 14px rgba(15, 23, 42, 0.07)' : '0 8px 18px rgba(0, 0, 0, 0.22)',
    },

    // The month card: square, as the web's aspect-ratio: 1.
    monthCard: { aspectRatio: 1, padding: 12 },
    monthHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
    dayHeading: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
    dayLabel: {
      fontFamily: fonts.bold,
      fontSize: 15.5,
      lineHeight: 19,
      color: light ? '#1e293b' : '#ffffff',
    },
    tag: {
      overflow: 'hidden',
      paddingVertical: 2,
      paddingHorizontal: 8,
      borderRadius: 999,
      borderWidth: 1,
      fontFamily: fonts.semibold,
      fontSize: 11.5,
      lineHeight: 14,
    },
    tag_weekend: {
      borderColor: 'rgba(248, 113, 113, 0.45)',
      color: light ? '#dc2626' : '#fca5a5',
      backgroundColor: 'rgba(248, 113, 113, 0.12)',
    },
    tag_weekday: {
      borderColor: 'rgba(167, 139, 250, 0.45)',
      color: VIOLET,
      backgroundColor: 'rgba(139, 92, 246, 0.14)',
    },
    tag_holiday: {
      borderColor: light ? 'rgba(22, 163, 74, 0.4)' : 'rgba(94, 186, 145, 0.38)',
      color: light ? '#15803d' : '#9ee0bc',
      backgroundColor: light ? 'rgba(22, 163, 74, 0.1)' : 'rgba(94, 186, 145, 0.12)',
    },
    nav: { flexDirection: 'row', gap: 7, alignSelf: 'flex-start' },
    navButton: {
      width: 30,
      height: 30,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.051)' : 'rgba(255, 255, 255, 0.06)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    navButtonPressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
      borderColor: 'rgba(139, 92, 246, 0.55)',
    },
    navButtonDisabled: { opacity: 0.35 },
    grid: { flex: 1, gap: 6 },
    weekRow: { flexDirection: 'row', gap: 6 },
    week: { flex: 1 },
    weekday: {
      flex: 1,
      paddingVertical: 3,
      textAlign: 'center',
      fontFamily: fonts.bold,
      fontSize: 9.5,
      letterSpacing: 0.57,
      textTransform: 'uppercase',
      color: SLATE,
    },
    weekdayWeekend: { color: 'rgba(251, 146, 60, 0.88)' },
    day: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      borderRadius: 7,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    dayHoliday: {
      backgroundColor: 'rgba(248, 113, 113, 0.1)',
      borderColor: 'rgba(248, 113, 113, 0.22)',
    },
    dayHolidayWeekend: {
      backgroundColor: 'rgba(251, 146, 60, 0.08)',
      borderColor: 'rgba(251, 146, 60, 0.28)',
    },
    dayCustom: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.093)' : 'rgba(255, 255, 255, 0.11)',
      borderColor: light ? 'rgba(15, 23, 42, 0.204)' : 'rgba(255, 255, 255, 0.24)',
    },
    dayPressed: {
      backgroundColor: 'rgba(139, 92, 246, 0.1)',
      borderColor: 'rgba(139, 92, 246, 0.45)',
    },
    daySelected: {
      backgroundColor: 'rgba(124, 58, 237, 0.22)',
      borderColor: 'rgba(139, 92, 246, 0.55)',
    },
    dayNumber: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 13 },
    dayNumberToday: { fontFamily: fonts.bold },
    todayLabel: {
      fontFamily: fonts.bold,
      fontSize: 8,
      lineHeight: 9,
      letterSpacing: 0.32,
      textTransform: 'uppercase',
      color: VIOLET,
    },
    todayLabelOutside: { color: 'rgba(196, 181, 253, 0.55)' },

    // A dark gray outline on frosted, see-through gray.
    toggle: {
      minHeight: 40,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.16)' : 'rgba(63, 63, 70, 0.95)',
      paddingHorizontal: 14,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      backgroundColor: light ? 'rgba(255, 255, 255, 0.55)' : 'rgba(113, 113, 122, 0.16)',
    },
    togglePressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.08)' : 'rgba(113, 113, 122, 0.28)',
    },
    toggleText: { fontFamily: fonts.semibold, fontSize: 14, color: palette.text },

    agenda: { gap: 9 },
    group: {
      minHeight: 150,
      paddingVertical: 16,
      paddingHorizontal: 16.5,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.034)' : 'rgba(255, 255, 255, 0.04)',
    },
    groupTitle: {
      marginBottom: 14,
      fontFamily: fonts.bold,
      fontSize: 11.5,
      letterSpacing: 0.92,
      textTransform: 'uppercase',
      color: light ? '#1e293b' : '#ffffff',
    },
    // The gap Daily Logs and Reminders leave between their rows.
    groupList: { gap: 8 },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
    empty: {
      fontFamily: fonts.regular,
      fontSize: 13.5,
      lineHeight: 20,
      color: MUTED,
      textAlign: 'center',
    },

    holidayCard: { paddingVertical: 16, paddingHorizontal: 18 },
    cardTitle: {
      marginBottom: 8,
      fontFamily: fonts.bold,
      fontSize: 16,
      lineHeight: 21,
      color: light ? '#1e293b' : '#ffffff',
    },
    tabs: { flexDirection: 'row', gap: 6, marginBottom: 10 },
    tab: {
      paddingVertical: 6,
      paddingHorizontal: 13.5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.025)' : 'rgba(255, 255, 255, 0.03)',
    },
    tabActive: {
      borderColor: 'rgba(139, 92, 246, 0.55)',
      backgroundColor: 'rgba(124, 58, 237, 0.14)',
    },
    tabText: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 14.5, color: MUTED },
    tabTextActive: { color: palette.text },
    holidayList: { gap: 7 },
    holidayItem: {
      gap: 3,
      paddingVertical: 8,
      paddingHorizontal: 9.5,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.051)' : 'rgba(255, 255, 255, 0.06)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.034)' : 'rgba(255, 255, 255, 0.04)',
    },
    holidayItemPressed: {
      backgroundColor: 'rgba(248, 113, 113, 0.1)',
      borderColor: 'rgba(248, 113, 113, 0.28)',
    },
    holidayItemCustomPressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.085)' : 'rgba(255, 255, 255, 0.1)',
      borderColor: light ? 'rgba(15, 23, 42, 0.204)' : 'rgba(255, 255, 255, 0.24)',
    },
    holidayItemSelected: {
      backgroundColor: 'rgba(248, 113, 113, 0.14)',
      borderColor: 'rgba(248, 113, 113, 0.45)',
    },
    holidayItemCustomSelected: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.111)' : 'rgba(255, 255, 255, 0.13)',
      borderColor: light ? 'rgba(15, 23, 42, 0.323)' : 'rgba(255, 255, 255, 0.38)',
    },
    holidayName: {
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 19,
      color: light ? '#dc2626' : '#fca5a5',
    },
    holidayNameCustom: { color: light ? '#1e293b' : '#ffffff' },
    holidayDate: { fontFamily: fonts.regular, fontSize: 11.5, lineHeight: 15, color: SLATE },
  });
};
