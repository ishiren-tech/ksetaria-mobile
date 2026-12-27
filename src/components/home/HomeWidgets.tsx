import { router } from 'expo-router';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
  type ReactNode,
  type Ref,
} from 'react';
import { BlurView } from 'expo-blur';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Modal,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeOutUp,
  runOnJS,
  useAnimatedKeyboard,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { Pressable } from '@/components/Pressable';
import {
  NoteEditor,
  type FormatState,
  type NoteRichEditorHandle,
} from '@/components/notes/NoteEditor';
import { NoteFormatToolbar } from '@/components/notes/NoteFormatToolbar';
import { NoteRichText } from '@/components/notes/NoteRichText';
import { Icon, Text } from '@/components/ui';
import { CategoryLabel, toDateKey } from '@/lib/dailyLogs';
import { getUpcomingHolidays } from '@/lib/holidays';
import type { FormatAction } from '@/lib/notes';
import {
  useCreateNote,
  useCustomHolidays,
  useDailyLogMonths,
  useHomeDraft,
  usePublicHolidays,
  useReminderList,
  useSaveHomeDraft,
} from '@/lib/queries';
import { parseReminderTime } from '@/lib/reminders';
import {
  DAILY_LOG_CATEGORIES,
  ReminderStatus,
  TaskStatus,
  type DailyLog,
  type DailyLogCategory,
  type TaskStatusValue,
} from '@/lib/types';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * The widgets of ksetaria-web's HomeDashboard (components/home/widgets), in
 * their Noir look (themes/noir/home-dashboard.css) and phone sizes
 * (shared/home-dashboard.css @media max-width 720px).
 */

/** Each list shows at most five, as the web's HOME_WIDGET_LIMIT. */
const LIMIT = 5;

/** The widgets' own colours: Noir's, or Blanc's (refinements/surfaces.css .home-widget). */
const homeColors = (palette: Palette) =>
  palette.name === 'light'
    ? {
        widget: palette.card,
        widgetPressed: 'rgba(248, 250, 252, 0.88)',
        border: palette.cardBorder,
        icon: '#2563eb',
        muted: palette.textMuted,
        meta: 'rgba(71, 85, 105, 0.9)',
        item: 'rgba(226, 232, 240, 0.7)',
        itemBorder: 'rgba(15, 23, 42, 0.1)',
        title: palette.heading,
      }
    : {
        widget: 'rgba(18, 18, 22, 0.72)',
        widgetPressed: 'rgba(32, 33, 41, 0.82)',
        border: 'rgba(255, 255, 255, 0.08)',
        icon: '#93c5fd',
        muted: 'rgba(226, 232, 240, 0.78)',
        meta: 'rgba(148, 163, 184, 0.92)',
        item: 'rgba(255, 255, 255, 0.04)',
        itemBorder: 'rgba(255, 255, 255, 0.06)',
        title: '#ffffff',
      };

type IconNames = Pick<ComponentProps<typeof Icon>, 'ios' | 'android'>;

// --- The widget -------------------------------------------------------------

function HomeWidget({
  title,
  titleContent,
  titleCursor = false,
  icon,
  onPress,
  minHeight,
  hideHeader = false,
  fitContent = false,
  cardRef,
  children,
}: {
  title: string;
  /** What the header shows instead of the title (a title being typed out). */
  titleContent?: string;
  /** The typing caret after the title. */
  titleCursor?: boolean;
  icon: IconNames;
  onPress?: () => void;
  minHeight: number;
  hideHeader?: boolean;
  /** Grows to fit what it holds, instead of filling its cell. */
  fitContent?: boolean;
  /** For measuring where the card sits (the note opens out of it). */
  cardRef?: Ref<ComponentRef<typeof View>>;
  children: ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  const palette = useTheme();
  return (
    <Pressable
      ref={cardRef}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={title}
      style={({ pressed }) => [styles.widget, { minHeight }, pressed && styles.widgetPressed]}>
      {!hideHeader ? (
        <View style={styles.header}>
          <View style={styles.headerIcon}>
            <Icon
              ios={icon.ios}
              android={icon.android}
              size={17}
              color={homeColors(palette).icon}
            />
          </View>
          <Text
            style={[styles.title, titleCursor && styles.titleTyping]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}>
            {titleContent ?? title}
          </Text>
          {titleCursor ? <View style={styles.cursor} /> : null}
        </View>
      ) : null}
      <View style={[styles.body, fitContent && styles.bodyFit]}>{children}</View>
    </Pressable>
  );
}

function Message({ text, error }: { text: string; error?: boolean }) {
  const styles = useThemedStyles(makeStyles);
  return <Text style={[styles.empty, error && styles.emptyError]}>{text}</Text>;
}

// --- Daily logs: today's month ----------------------------------------------

/** Today's logs, split by category for the tasks donut. */
export function useHomeTasks() {
  const todayKey = toDateKey();
  const months = useMemo(() => {
    const [year, month] = todayKey.split('-').map(Number);
    return [{ year, month }];
  }, [todayKey]);

  const queries = useDailyLogMonths(months);
  const isLoading = queries.some((query) => query.isPending);
  const error = queries.find((query) => query.isError)?.error;

  const todayTasks = useMemo(() => {
    const byId = new Map<string, DailyLog>();
    for (const query of queries)
      for (const log of query.data ?? []) if (log.date === todayKey) byId.set(log.id, log);
    return [...byId.values()];
  }, [queries, todayKey]);

  const byCategory = useMemo(
    () =>
      Object.fromEntries(
        DAILY_LOG_CATEGORIES.map((category) => [
          category,
          breakdown(todayTasks.filter((task) => task.category === category)),
        ])
      ) as Record<DailyLogCategory, ReturnType<typeof breakdown>>,
    [todayTasks]
  );

  return {
    todayTasks: [...todayTasks]
      .sort((left, right) => left.task.localeCompare(right.task))
      .slice(0, LIMIT),
    byCategory,
    isLoading,
    error: error ? error.message || 'Failed to load tasks.' : null,
  };
}

/** The web's donut colours (.home-widget--weekly-status, Noir and Blanc). */
const DONUT_COLORS: Record<'dark' | 'light', Record<TaskStatusValue, string>> = {
  dark: {
    [TaskStatus.NotStarted]: '#a3b1c6',
    [TaskStatus.InProgress]: '#38d9fc',
    [TaskStatus.Done]: '#34e07f',
    [TaskStatus.Blocked]: '#ff6b81',
  },
  light: {
    [TaskStatus.NotStarted]: '#94a3b8',
    [TaskStatus.InProgress]: '#7aa8f0',
    [TaskStatus.Done]: '#6bbf86',
    [TaskStatus.Blocked]: '#e08a8a',
  },
};
const DONUT_ORDER: TaskStatusValue[] = [
  TaskStatus.NotStarted,
  TaskStatus.InProgress,
  TaskStatus.Done,
  TaskStatus.Blocked,
];

function breakdown(tasks: DailyLog[]) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 } as Record<TaskStatusValue, number>;
  for (const task of tasks) if (counts[task.status] != null) counts[task.status] += 1;
  const total = DONUT_ORDER.reduce((sum, status) => sum + counts[status], 0);
  return {
    total,
    segments: DONUT_ORDER.map((status) => ({
      status,
      count: counts[status],
      ratio: total ? counts[status] / total : 0,
    })),
  };
}

// --- Task insights donut -----------------------------------------------------

/** Types a title out, deleting the old one first, as the web's useTypewriterText. */
function useTypewriter(text: string) {
  const [shown, setShown] = useState('');
  // One character per step: back to what the new title shares with the old,
  // then forward to the new title.
  useEffect(() => {
    if (shown === text) return;
    const deleting = !text.startsWith(shown);
    const timer = setTimeout(
      () => setShown(deleting ? shown.slice(0, -1) : text.slice(0, shown.length + 1)),
      deleting ? 20 : 32
    );
    return () => clearTimeout(timer);
  }, [shown, text]);
  return { shown, typing: shown !== text };
}

const CENTER = 60;
const RADIUS = 48;
const STROKE = 10;

function ringPoint(fraction: number) {
  const angle = fraction * Math.PI * 2 - Math.PI / 2;
  return [CENTER + RADIUS * Math.cos(angle), CENTER + RADIUS * Math.sin(angle)];
}

/** One status's stretch of the ring, clockwise from 12 o'clock. */
function ringArc(from: number, to: number) {
  const [sx, sy] = ringPoint(from);
  const [ex, ey] = ringPoint(to);
  return `M ${sx.toFixed(3)} ${sy.toFixed(3)} A ${RADIUS} ${RADIUS} 0 ${to - from > 0.5 ? 1 : 0} 1 ${ex.toFixed(3)} ${ey.toFixed(3)}`;
}

export function TaskInsightsWidget() {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [category, setCategory] = useState<DailyLogCategory>(DAILY_LOG_CATEGORIES[0]);
  const { byCategory, isLoading } = useHomeTasks();
  const label = CategoryLabel[category];
  const { shown, typing } = useTypewriter(label);
  const { total, segments } = byCategory[category];
  // Each status's stretch of the ring, laid end to end.
  const arcs = segments
    .filter((segment) => segment.count > 0)
    .reduce<{ status: TaskStatusValue; from: number; to: number }[]>((laid, segment) => {
      const from = laid.at(-1)?.to ?? 0;
      return [...laid, { status: segment.status, from, to: Math.min(1, from + segment.ratio) }];
    }, []);

  return (
    <HomeWidget
      title="Daily Tasks"
      icon={{ ios: 'chart.pie', android: 'pie_chart' }}
      minHeight={152}
      // The card opens Daily Logs; the donut itself switches category.
      onPress={() => router.push('/daily-logs')}>
      {isLoading ? (
        <Message text="Loading tasks status..." />
      ) : (
        <Pressable
          style={styles.donut}
          onPress={() =>
            setCategory(
              (current) =>
                DAILY_LOG_CATEGORIES[
                  (DAILY_LOG_CATEGORIES.indexOf(current) + 1) % DAILY_LOG_CATEGORIES.length
                ]
            )
          }
          accessibilityRole="button"
          accessibilityLabel={`${label} tasks today: ${total}`}
          accessibilityHint="Shows the next category">
          <Svg width="100%" height="100%" viewBox="0 0 120 120">
            <Circle
              cx={CENTER}
              cy={CENTER}
              r={RADIUS}
              fill="none"
              stroke="rgba(148, 163, 184, 0.38)"
              strokeWidth={STROKE}
            />
            {arcs.map(({ status, from, to }) =>
              // A segment that is the whole ring is drawn as the ring itself.
              to - from >= 0.9999 ? (
                <Circle
                  key={status}
                  cx={CENTER}
                  cy={CENTER}
                  r={RADIUS}
                  fill="none"
                  stroke={DONUT_COLORS[palette.name][status]}
                  strokeWidth={STROKE}
                />
              ) : (
                <Path
                  key={status}
                  d={ringArc(from, to)}
                  fill="none"
                  stroke={DONUT_COLORS[palette.name][status]}
                  strokeWidth={STROKE}
                />
              )
            )}
          </Svg>
          <View style={styles.donutCenter} pointerEvents="none">
            <Animated.Text
              key={`${category}-${total}`}
              entering={FadeInDown.duration(340)}
              exiting={FadeOutUp.duration(200)}
              style={styles.donutTotal}>
              {total}
            </Animated.Text>
            <Text style={styles.donutLabel}>
              {shown}
              {typing ? '|' : ''}
            </Text>
          </View>
        </Pressable>
      )}
    </HomeWidget>
  );
}

// --- Note --------------------------------------------------------------------

const NOTE_ACCENTS = ['violet', 'blue', 'emerald', 'amber', 'rose', 'slate'];
const NOTE_BODY_MAX_LENGTH = 8000;
/** The account copy waits for a pause in typing, as the web's draft does. */
const DRAFT_SAVE_DELAY_MS = 3000;

type DraftStatus = 'saving' | 'saved' | 'error';
/** Where the Home note card sits on screen, for the editor to grow out of. */
type CardRect = { x: number; y: number; width: number; height: number };
const OPEN_MS = 420;
const NOTE_FONT_SIZE = 14.5;
const NOTE_LINE_HEIGHT = 21;
const CLOSE_MS = 300;

const DRAFT_STATUS_LABEL: Record<DraftStatus, string> = {
  saving: 'Saving draft…',
  saved: 'Draft saved',
  error: 'Draft not saved',
};

/**
 * The Home note: a draft kept on the account while it is written (it shows on
 * the Notes page and on the website), turned into a note by Save. Written
 * in the web's rich editor; bold, lists and checklists are kept as markdown.
 */
export function NoteWidget() {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const draftQuery = useHomeDraft();
  const saveDraft = useSaveHomeDraft();
  const createNote = useCreateNote();
  const [note, setNote] = useState<string | null>(null);
  const [status, setStatus] = useState<DraftStatus>('saved');
  // Writing happens over a blurred Home: the card grows out of its place
  // into an editor that reaches from the top of the screen to the keyboard,
  // its height following the keyboard as it comes up and goes down.
  const [writing, setWriting] = useState(false);
  const card = useRef<ComponentRef<typeof View>>(null);
  const [origin, setOrigin] = useState<CardRect | null>(null);
  const opened = useSharedValue(0);
  const keyboard = useAnimatedKeyboard();
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const editor = useRef<NoteRichEditorHandle>(null);
  // A tool tapped on the card, for the editor to apply once it is open.
  const [startWith, setStartWith] = useState<FormatAction | null>(null);
  const [formatState, setFormatState] = useState<FormatState | undefined>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const text = note ?? draftQuery.data?.body ?? '';
  const hasText = text.trim().length > 0;

  useEffect(() => () => clearTimeout(timer.current), []);

  /** Grows the card into the editor, the keyboard rising with it. */
  function open(action: FormatAction | null = null) {
    card.current?.measureInWindow((x, y, width, height) => {
      setOrigin({ x, y, width, height });
      setStartWith(action);
      setFormatState(undefined);
      setWriting(true);
    });
  }

  // Let go of the field first, or iOS keeps the keyboard tied to it and won't
  // raise it the next time; the editor shrinks back into the card as it goes.
  function close() {
    editor.current?.blur();
    Keyboard.dismiss();
    opened.set(
      withTiming(0, { duration: CLOSE_MS, easing: Easing.inOut(Easing.cubic) }, (done) => {
        if (done) runOnJS(setWriting)(false);
      })
    );
  }

  // The editor is up and has taken the focus, so the keyboard is on its way:
  // the card grows with it. (Until then the editor waits unseen over the card.)
  function ready() {
    // Eased in and out: raising the keyboard holds up the first frames, and a
    // curve that starts slowly keeps the growth from jumping past them.
    opened.set(withTiming(1, { duration: OPEN_MS, easing: Easing.inOut(Easing.cubic) }));
  }

  const target = { top: insets.top + 12, side: 13.5 };
  const editorFrame = useAnimatedStyle(() => {
    const p = opened.get();
    const from = origin ?? { x: target.side, y: target.top, width: 0, height: 0 };
    const lerp = (a: number, b: number) => a + (b - a) * p;
    const fromBottom = screen.height - (from.y + from.height);
    return {
      top: lerp(from.y, target.top),
      left: lerp(from.x, target.side),
      right: lerp(screen.width - (from.x + from.width), target.side),
      // Down to just above the keyboard, frame by frame as it moves.
      bottom: lerp(fromBottom, Math.max(keyboard.height.get(), insets.bottom) + 12),
      opacity: p > 0 ? 1 : 0,
    };
  });
  const backdrop = useAnimatedStyle(() => ({ opacity: opened.get() }));

  function change(next: string) {
    setNote(next);
    setStatus('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      saveDraft.mutate(next, {
        onSuccess: () => setStatus('saved'),
        onError: () => setStatus('error'),
      });
    }, DRAFT_SAVE_DELAY_MS);
  }

  async function save() {
    const body = text.trim();
    if (!body) return Alert.alert('Write a note before saving.');
    if (body.length > NOTE_BODY_MAX_LENGTH) {
      return Alert.alert(`Note must be ${NOTE_BODY_MAX_LENGTH} characters or fewer.`);
    }
    clearTimeout(timer.current);
    try {
      await createNote.mutateAsync({
        title: '',
        body,
        accent: NOTE_ACCENTS[Math.floor(Math.random() * NOTE_ACCENTS.length)],
      });
      // The draft became a note, so it is cleared.
      setNote('');
      setStatus('saved');
      saveDraft.mutate('');
      close();
    } catch (caught) {
      Alert.alert('Failed to create note.', caught instanceof Error ? caught.message : undefined);
    }
  }

  const actions = hasText ? (
    <View style={styles.noteActions}>
      <Text style={styles.noteStatus} accessibilityLiveRegion="polite">
        {DRAFT_STATUS_LABEL[status]}
      </Text>
      <Pressable
        onPress={save}
        disabled={createNote.isPending}
        accessibilityRole="button"
        style={({ pressed }) => [styles.noteSave, pressed && styles.noteSavePressed]}>
        {createNote.isPending ? (
          <ActivityIndicator size="small" color={palette.text} />
        ) : (
          <Text style={styles.noteSaveText}>Save</Text>
        )}
      </Pressable>
    </View>
  ) : null;

  return (
    <>
      <HomeWidget
        title="Note"
        icon={{ ios: 'square.and.pencil', android: 'edit_note' }}
        // Takes the rest of the screen; at least this much on a short one.
        minHeight={140}
        cardRef={card}
        // Anywhere on the card starts writing.
        onPress={() => open()}>
        <View style={styles.noteField}>
          {/* The draft as it will read, bold, lists and all. */}
          <View style={styles.notePreviewArea}>
            {/* Laid over the area, so a long draft never makes the card taller
                (and pushes Home under the buttons along the bottom). */}
            <View style={styles.notePreviewFill}>
              {hasText ? (
                <NoteRichText value={text} textStyle={styles.notePreview} />
              ) : (
                <Text style={[styles.notePreview, styles.notePlaceholder]}>Write a note...</Text>
              )}
            </View>
          </View>
          <View style={styles.noteFooter}>
            <NoteFormatToolbar
              bare
              // On into the editor, applied at the end of the note.
              onFormat={open}
              disabled={createNote.isPending}
              style={styles.noteTools}
            />
            {actions}
          </View>
        </View>
      </HomeWidget>

      <Modal
        visible={writing}
        transparent
        // Its own animation: the card growing out of its place.
        animationType="none"
        statusBarTranslucent
        onRequestClose={() => close()}>
        <Animated.View style={[StyleSheet.absoluteFill, backdrop]}>
          <BlurView style={StyleSheet.absoluteFill} intensity={40} tint={palette.blurTint} />
          <View style={[StyleSheet.absoluteFill, styles.noteScrim]} />
          {/* Tapping the blurred Home puts the note away. */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => close()}
            accessibilityRole="button"
            accessibilityLabel="Close note"
          />
        </Animated.View>
        <Animated.View style={[styles.noteEditor, editorFrame]}>
          <HomeWidget
            title="Note"
            icon={{ ios: 'square.and.pencil', android: 'edit_note' }}
            minHeight={0}>
            <View style={styles.noteField}>
              <NoteEditor
                ref={editor}
                value={text}
                onChange={change}
                autoFocus
                startWith={startWith}
                onReady={ready}
                onFormatState={setFormatState}
                editable={!createNote.isPending}
                fontSize={NOTE_FONT_SIZE}
                lineHeight={NOTE_LINE_HEIGHT}
              />
              <View style={styles.noteFooter}>
                <NoteFormatToolbar
                  bare
                  onFormat={(action) => editor.current?.format(action)}
                  active={formatState}
                  disabled={createNote.isPending}
                  style={styles.noteTools}
                />
                {actions}
              </View>
            </View>
          </HomeWidget>
        </Animated.View>
      </Modal>
    </>
  );
}

// --- Today's reminders, at a glance ---------------------------------------------

/**
 * How many reminders are due today, and the next one still to come: a half
 * width card beside the holidays. Tapping it opens Reminders.
 */
export function TodaysRemindersWidget() {
  const now = new Date();
  const query = useReminderList({ year: now.getFullYear(), month: now.getMonth() + 1 });
  const todayKey = toDateKey();
  const todays = useMemo(
    () =>
      (query.data ?? [])
        .map((reminder) => ({ reminder, due: parseReminderTime(reminder.dueTime) }))
        .filter((item): item is { reminder: (typeof item)['reminder']; due: Date } =>
          Boolean(item.due && toDateKey(item.due) === todayKey)
        )
        .sort((left, right) => left.due.getTime() - right.due.getTime()),
    [query.data, todayKey]
  );
  const next = todays.find(
    ({ reminder, due }) => Number(reminder.status) !== ReminderStatus.Sent && due >= now
  );

  return (
    <HomeWidget
      title="Reminders"
      icon={{ ios: 'bell', android: 'notifications' }}
      minHeight={152}
      onPress={() => router.replace('/reminders')}>
      {query.isPending ? (
        <Message text="Loading reminders..." />
      ) : query.isError ? (
        <Message text={query.error.message} error />
      ) : (
        <Glance
          count={todays.length}
          label={todays.length === 1 ? 'reminder today' : 'reminders today'}
          next={
            next
              ? {
                  when: next.due.toLocaleTimeString(undefined, {
                    hour: 'numeric',
                    minute: '2-digit',
                  }),
                  what: next.reminder.reminder,
                }
              : null
          }
          none="Nothing due today"
        />
      )}
    </HomeWidget>
  );
}

// --- Holidays left this year ------------------------------------------------------

/**
 * How many holidays (public and your own) are left this year, and the next
 * one: a half width card beside today's reminders. Tapping it opens the
 * Calendar.
 */
export function HolidaysLeftWidget() {
  const year = new Date().getFullYear();
  const publicQuery = usePublicHolidays([year, year + 1]);
  const customQuery = useCustomHolidays(year);
  const left = useMemo(
    () => getUpcomingHolidays(publicQuery.data ?? {}, customQuery.data ?? []),
    [publicQuery.data, customQuery.data]
  );
  const next = left[0];

  return (
    <HomeWidget
      title="Holidays"
      icon={{ ios: 'calendar', android: 'calendar_month' }}
      minHeight={152}
      onPress={() => router.replace('/calendar')}>
      {publicQuery.isPending ? (
        <Message text="Loading holidays..." />
      ) : publicQuery.isError ? (
        <Message text="Could not load holidays." error />
      ) : (
        <Glance
          count={left.length}
          label={`${left.length === 1 ? 'day' : 'days'} left in ${year}`}
          next={
            next
              ? {
                  when: parseDateKeyLabel(next.dateKey),
                  what: next.name,
                }
              : null
          }
          none="None left this year"
        />
      )}
    </HomeWidget>
  );
}

/** "25 Dec", short enough for a half width card, or "Today". */
function parseDateKeyLabel(dateKey: string) {
  if (dateKey === toDateKey()) return 'Today';
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** A count, what it counts, and the next one coming up. */
function Glance({
  count,
  label,
  next,
  none,
}: {
  count: number;
  label: string;
  next: { when: string; what: string } | null;
  none: string;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.glance} accessibilityLabel={`${count} ${label}`}>
      <View style={styles.glanceCount}>
        <Animated.Text key={count} entering={FadeInDown.duration(340)} style={styles.glanceNumber}>
          {count}
        </Animated.Text>
        <Text style={styles.glanceLabel} numberOfLines={2}>
          {label}
        </Text>
      </View>
      {next ? (
        <View style={styles.glanceNext}>
          <Text style={styles.glanceWhen} numberOfLines={1}>
            Next · {next.when}
          </Text>
          <Text style={styles.glanceWhat} numberOfLines={2}>
            {next.what}
          </Text>
        </View>
      ) : (
        <View style={styles.glanceNext}>
          <Text style={styles.glanceNone}>{none}</Text>
        </View>
      )}
    </View>
  );
}

const makeStyles = (palette: Palette) => {
  const colors = palette;
  const C = homeColors(palette);
  const light = palette.name === 'light';
  const NUMBER = {
    fontFamily: fonts.bold,
    fontSize: 30,
    lineHeight: 34,
    color: colors.text,
    fontVariant: ['tabular-nums' as const],
  };
  return StyleSheet.create({
    widget: {
      // Fills its grid cell, so the donut matches the familiar's cell beside it.
      flexGrow: 1,
      padding: 17,
      paddingHorizontal: 19,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: C.border,
      backgroundColor: C.widget,
    },
    widgetPressed: { backgroundColor: C.widgetPressed },
    header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 22 },
    headerIcon: { boxShadow: '0 0 8px rgba(96, 165, 250, 0.35)', borderRadius: 9 },
    title: { flex: 1, fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21, color: C.title },
    // While typing, the title does not stretch, so the caret follows its end.
    titleTyping: { flex: 0, flexShrink: 1 },
    cursor: { width: 2, height: 16, backgroundColor: C.title },
    body: { flex: 1, justifyContent: 'center' },
    bodyFit: { flex: 0 },
    empty: {
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 20,
      color: C.muted,
      textAlign: 'center',
    },
    emptyError: { color: light ? '#dc2626' : '#fca5a5' },
    glance: { flex: 1, justifyContent: 'space-between', gap: 12 },
    glanceCount: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
    // Every widget's big number is set alike: the reminders, the days left
    // and the tasks in the donut.
    glanceNumber: NUMBER,
    glanceLabel: { flexShrink: 1, fontFamily: fonts.medium, fontSize: 12, color: C.muted },
    // One size whatever it holds: "Next · …" and a name of up to two lines, or
    // the nothing-due line alone, centred in the same space.
    glanceNext: {
      height: 66,
      justifyContent: 'center',
      gap: 2,
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: C.itemBorder,
      backgroundColor: C.item,
    },
    glanceWhen: { fontFamily: fonts.semibold, fontSize: 11.5, color: C.icon },
    // The same size as the "Next · …" line above it.
    glanceWhat: { fontFamily: fonts.medium, fontSize: 11.5, lineHeight: 15.5, color: colors.text },
    glanceNone: {
      textAlign: 'center',
      fontFamily: fonts.medium,
      fontSize: 11.5,
      lineHeight: 15.5,
      color: C.muted,
    },
    donut: { flex: 1, aspectRatio: 1, alignSelf: 'center', maxHeight: 112 },
    donutCenter: {
      ...StyleSheet.absoluteFill,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 1,
    },
    donutTotal: NUMBER,
    donutLabel: { fontFamily: fonts.medium, fontSize: 10, letterSpacing: 0.2, color: C.muted },
    noteField: { alignSelf: 'stretch', flex: 1, gap: 10 },
    notePreview: {
      color: colors.text,
      fontFamily: fonts.regular,
      fontSize: NOTE_FONT_SIZE,
      lineHeight: NOTE_LINE_HEIGHT,
    },
    // The draft fills what the card has to spare, cut off at its foot.
    notePreviewArea: { flex: 1, minHeight: 20, overflow: 'hidden' },
    notePreviewFill: { position: 'absolute', top: 0, left: 0, right: 0 },
    notePlaceholder: { color: colors.textDim },
    // Solid over the blur, placed and sized by its animation.
    noteEditor: {
      position: 'absolute',
      borderRadius: 12,
      overflow: 'hidden',
      backgroundColor: light ? '#ffffff' : '#111116',
    },
    noteScrim: { backgroundColor: light ? 'rgba(148, 163, 184, 0.28)' : 'rgba(5, 6, 12, 0.35)' },
    // One row under a fine rule, on the card and in the editor alike: the
    // tools on the left, the draft's state and Save on the right.
    noteFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingTop: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: C.border,
    },
    // Grows across the row (flexGrow itself: the toolbar's own flexGrow: 0
    // would beat a flex shorthand), with a height of its own.
    // Pulled left so the first tool's glyph lines up with the text above it.
    noteTools: { flexGrow: 1, flexShrink: 1, height: 38, marginLeft: -9 },
    noteActions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 10,
    },
    noteStatus: { fontFamily: fonts.regular, fontSize: 12, color: C.muted },
    noteSave: {
      minWidth: 64,
      minHeight: 32,
      paddingHorizontal: 14,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.action,
    },
    noteSavePressed: { backgroundColor: colors.actionPressed },
    noteSaveText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.onAction },
  });
};
