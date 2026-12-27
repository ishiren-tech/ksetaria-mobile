import { router } from 'expo-router';
import { useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text as RNText,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Pressable } from '@/components/Pressable';
import { useSignedInUser } from '@/auth/AuthProvider';
import { AppPage } from '@/components/app/AppPage';
import { SelectField, type SelectOption } from '@/components/app/HeaderControls';
import {
  BreakdownBars,
  CompletionTrendChart,
  CountUp,
  MUTED,
  StatusBarChart,
  StatusSplit,
} from '@/components/insights/InsightsCharts';
import { Icon, Text } from '@/components/ui';
import {
  INSIGHTS_COLORS,
  INSIGHTS_EMPTY_MESSAGE,
  INSIGHTS_FOCUS_EMPTY,
  INSIGHTS_LOADING_MESSAGE,
  INSIGHTS_LOCKED_BODY,
  INSIGHTS_LOCKED_HINT,
  INSIGHTS_LOCKED_PERKS,
  INSIGHTS_LOCKED_TITLE,
  INSIGHTS_RANGE_OPTIONS,
  buildBucketSeries,
  buildCategoryBreakdown,
  buildFocusActions,
  buildInsightsFigures,
  buildInsightsNarrative,
  buildInsightsPeriod,
  buildPriorityBreakdown,
  buildStatusSegments,
  buildSummaryFigureRows,
  buildSummaryNarrative,
  buildSummaryReport,
  getLatestSummaryMonth,
  getMonthLabel,
  hasInsightsAccess,
  isSummaryMonthAvailable,
  selectRowsInWindow,
  type FigureRowId,
  type InsightsFigures,
  type InsightsRange,
  type Spotlight,
} from '@/lib/insights';
import { useDailyLogList } from '@/lib/queries';
import { usePullToRefresh } from '@/lib/usePullToRefresh';
import { fonts, themeColor, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import { yearFilterOptions } from '@/lib/yearFilter';

/*
 * Insights & Summary, after ksetaria-web's InsightsShellLayout at phone
 * width (insights.css max-width 760px): range, month and year in the header;
 * then one column of the reading of the period, its figures, the facts pulled
 * from them and the charts behind them all; then the month's focus list or
 * wrap-up and its summary figures. Free accounts see what the pass unlocks.
 */

type IconNames = Pick<ComponentProps<typeof Icon>, 'ios' | 'android'>;

const MONTH_OPTIONS: SelectOption<number>[] = Array.from({ length: 12 }, (_, index) => ({
  value: index + 1,
  label: getMonthLabel(index + 1),
}));

/** themes/noir main-page.css */
const TONE = {
  done: '#34e07f',
  inProgress: '#38d9fc',
  notStarted: '#94a3b8',
  blocked: '#f87171',
};

/** #rrggbb at an alpha, for the icon wells' tinted grounds. */
function tint(hex: string, alpha: number) {
  const value = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}

const NO_LOGS_SCOPE = { category: null, year: null, month: null, deleted: false };

export { PageErrorScreen as ErrorBoundary } from '@/components/app/ErrorScreen';

export default function InsightsScreen() {
  const tc = (color: string) => themeColor(palette, color);
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { user } = useSignedInUser();
  const canUseInsights = hasInsightsAccess(user.subscription);
  // One clock for the page, so a card and the chart beside it agree on what has passed.
  const [now] = useState(() => new Date());
  const [range, setRange] = useState<InsightsRange>('week');
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());

  const logsQuery = useDailyLogList(NO_LOGS_SCOPE);
  const pullToRefresh = usePullToRefresh(logsQuery.refetch);
  const rows = useMemo(() => logsQuery.data ?? [], [logsQuery.data]);
  const isLoading = logsQuery.isPending;

  const insights = useMemo(() => {
    const period = buildInsightsPeriod({ range, month, year, rows, now });
    const windowRows = selectRowsInWindow(rows, period);
    const figures = buildInsightsFigures(windowRows, now);
    const bucketSeries = buildBucketSeries(rows, period);
    const priorityBreakdown = buildPriorityBreakdown(windowRows);
    const categoryBreakdown = buildCategoryBreakdown(windowRows);
    return {
      period,
      rowCount: windowRows.length,
      figures,
      statusSegments: buildStatusSegments(windowRows),
      bucketSeries,
      priorityBreakdown,
      categoryBreakdown,
      narrative: buildInsightsNarrative({
        figures,
        bucketSeries,
        categoryBreakdown,
        priorityBreakdown,
        period,
        now,
      }),
    };
  }, [range, month, year, rows, now]);

  const summary = useMemo(() => {
    const report = buildSummaryReport(rows, month, year, now);
    return {
      report,
      isAvailable: isSummaryMonthAvailable(month, year, now),
      isCurrentMonth: month === now.getMonth() + 1 && year === now.getFullYear(),
      latest: getLatestSummaryMonth(now),
      narrative: buildSummaryNarrative(report),
      focusActions: buildFocusActions(
        report.figures,
        report.priorityBreakdown,
        report.categoryBreakdown
      ),
    };
  }, [rows, month, year, now]);

  if (!canUseInsights) {
    return (
      <AppPage title="Insights & Summary">
        <ScrollView contentContainerStyle={[styles.page, styles.pageCentered]}>
          <LockedPanel />
        </ScrollView>
      </AppPage>
    );
  }

  const isEmpty = !isLoading && insights.rowCount === 0;
  const chartsEmpty = isEmpty || isLoading;
  const emptyMessage = isLoading ? INSIGHTS_LOADING_MESSAGE : INSIGHTS_EMPTY_MESSAGE;
  // A new window replays the charts' drawing, so a range change reads as new data.
  const windowKey = `${insights.period.range}-${insights.period.windowLabel}`;
  const { period, figures } = insights;

  return (
    <AppPage
      title="Insights & Summary"
      headerBelow={
        <View style={styles.filterRow}>
          <SelectField
            style={styles.flex}
            value={range}
            options={INSIGHTS_RANGE_OPTIONS}
            onChange={setRange}
            accessibilityLabel="Group insights by"
          />
          <SelectField
            style={styles.flex}
            value={month}
            options={MONTH_OPTIONS}
            onChange={setMonth}
            accessibilityLabel="Month"
          />
          <SelectField
            style={styles.flex}
            value={year}
            options={yearFilterOptions(now)}
            onChange={setYear}
            accessibilityLabel="Year"
          />
        </View>
      }>
      <ScrollView
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl {...pullToRefresh} tintColor={palette.textMuted} />}>
        {logsQuery.isError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {logsQuery.error.message || 'Failed to load daily logs.'}
          </Text>
        ) : null}

        <InsightsCard
          index={0}
          title="Adventurer Insights"
          hideHeader
          isEmpty={isLoading || isEmpty}
          emptyMessage={emptyMessage}>
          <View>
            <Text style={styles.headline}>{insights.narrative.headline}</Text>
            <Lead text={insights.narrative.lead} />
          </View>
        </InsightsCard>

        <RhythmTile figures={figures} />
        <StatTiles figures={figures} windowLabel={period.windowLabel} />
        {chartsEmpty ? null : <Spotlights spotlights={insights.narrative.spotlights} />}

        <InsightsCard
          index={3}
          title="Tasks by Status"
          isEmpty={chartsEmpty}
          emptyMessage={emptyMessage}>
          <StatusBarChart
            key={windowKey}
            buckets={insights.bucketSeries.buckets}
            maxTotal={insights.bucketSeries.maxTotal}
            bucketNoun={period.bucketNoun}
          />
        </InsightsCard>

        <InsightsCard
          index={4}
          title="Completion Rate"
          subtitle={`${period.bucketNoun.charAt(0).toUpperCase()}${period.bucketNoun.slice(1)}ly completion rate (${period.windowLabel})`}
          isEmpty={chartsEmpty}
          emptyMessage={emptyMessage}>
          <CompletionTrendChart
            key={windowKey}
            buckets={insights.bucketSeries.buckets}
            bucketNoun={period.bucketNoun}
          />
        </InsightsCard>

        <InsightsCard
          index={5}
          title="Status Split"
          isEmpty={chartsEmpty}
          emptyMessage={emptyMessage}>
          <StatusSplit key={windowKey} segments={insights.statusSegments} total={figures.total} />
        </InsightsCard>

        <InsightsCard
          index={6}
          title="Priority Breakdown"
          isEmpty={chartsEmpty}
          emptyMessage={emptyMessage}>
          <BreakdownBars
            key={windowKey}
            entries={insights.priorityBreakdown}
            total={figures.total}
          />
        </InsightsCard>

        <InsightsCard
          index={7}
          title="Task Type Breakdown"
          isEmpty={chartsEmpty}
          emptyMessage={emptyMessage}>
          <BreakdownBars
            key={windowKey}
            entries={insights.categoryBreakdown}
            total={figures.total}
          />
        </InsightsCard>

        {/* One slot, two answers: what to do next while the month runs, how it went once ended. */}
        {summary.isCurrentMonth ? <FocusCard actions={summary.focusActions} /> : null}
        {summary.isAvailable ? (
          <InsightsCard
            index={8}
            title={`${summary.report.periodLabel} Wrap-Up`}
            titleIcon={{ ios: 'checklist.checked', android: 'assignment_turned_in' }}>
            {summary.narrative.wentWell.length === 0 &&
            summary.narrative.couldImprove.length === 0 ? (
              <Text style={styles.empty}>No tasks were logged this month.</Text>
            ) : (
              <View style={styles.verdicts}>
                <Verdict
                  heading="What went well"
                  items={summary.narrative.wentWell}
                  color={tc(INSIGHTS_COLORS.good)}
                />
                <Verdict
                  heading="What could improve"
                  items={summary.narrative.couldImprove}
                  color={tc(INSIGHTS_COLORS.priorityHigh)}
                />
              </View>
            )}
          </InsightsCard>
        ) : null}

        <InsightsCard
          index={9}
          title="Monthly Summary"
          isEmpty={isLoading}
          emptyMessage={INSIGHTS_LOADING_MESSAGE}
          // The month it covers, on the right of the title.
          action={<Text style={styles.cardPeriod}>{summary.report.periodLabel}</Text>}>
          <SummaryFigures rows={buildSummaryFigureRows(summary.report)} />
          {summary.isAvailable ? null : (
            <Text style={styles.footnote}>Available once this month has ended</Text>
          )}
        </InsightsCard>
      </ScrollView>
    </AppPage>
  );
}

/** The panel every chart sits in; `hideHeader` keeps the title only as its accessible name. */
function InsightsCard({
  index,
  title,
  titleIcon,
  subtitle,
  action,
  hideHeader,
  isEmpty,
  emptyMessage,
  children,
}: {
  index: number;
  title: string;
  titleIcon?: IconNames;
  subtitle?: string;
  action?: ReactNode;
  hideHeader?: boolean;
  isEmpty?: boolean;
  emptyMessage?: string;
  children: ReactNode;
}) {
  const palette = useTheme();
  const tc = (color: string) => themeColor(palette, color);
  const styles = useThemedStyles(makeStyles);
  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index, 6) * 60).duration(340)}
      style={[styles.surface, styles.card, hideHeader && styles.cardCompact]}
      accessibilityLabel={title}>
      {hideHeader ? null : (
        <View style={styles.cardHeader}>
          <View style={styles.flexShrink}>
            <View style={styles.cardTitleRow}>
              {titleIcon ? (
                <Icon {...titleIcon} size={18} color={tc(INSIGHTS_COLORS.accent)} />
              ) : null}
              <Text style={styles.cardTitle} accessibilityRole="header">
                {title}
              </Text>
            </View>
            {subtitle ? <Text style={styles.cardSubtitle}>{subtitle}</Text> : null}
          </View>
          {action}
        </View>
      )}
      <View style={styles.cardBody}>
        {isEmpty ? <Text style={styles.empty}>{emptyMessage}</Text> : children}
      </View>
    </Animated.View>
  );
}

/** The lead marks its figures with {braces}; odd pieces of the split are the figures. */
function Lead({ text }: { text: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Text style={styles.lead}>
      {text.split(/\{([^}]*)\}/g).map((part, index) =>
        index % 2 === 1 ? (
          <RNText key={index} style={styles.leadFigure}>
            {part}
          </RNText>
        ) : (
          part
        )
      )}
    </Text>
  );
}

/** An icon on a square of its own colour, as tall as a figure over its label. */
function IconWell({ icon, color }: { icon: IconNames; color: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.iconWell, { backgroundColor: tint(color, 0.16) }]}>
      <Icon {...icon} size={22} color={color} />
    </View>
  );
}

/** Active days and the streak: one fact seen twice, so one tile. */
function RhythmTile({ figures }: { figures: InsightsFigures }) {
  const palette = useTheme();
  const tc = (color: string) => themeColor(palette, color);
  const styles = useThemedStyles(makeStyles);
  const streak = figures.isStreakLive ? figures.endingStreak : figures.longestStreak;
  return (
    <Animated.View
      entering={FadeInDown.delay(60).duration(340)}
      style={[styles.tile, styles.rhythmTile]}>
      <View style={styles.rhythm}>
        <IconWell
          icon={{ ios: 'calendar.badge.checkmark', android: 'event_available' }}
          color={tc(TONE.inProgress)}
        />
        <View>
          <Text style={styles.rhythmValue}>
            <CountUp value={figures.activeDays} />
          </Text>
          <Text style={styles.rhythmLabel}>Active Days</Text>
        </View>
      </View>
      <View style={[styles.rhythm, styles.rhythmSecond]}>
        <IconWell
          icon={{ ios: 'flame', android: 'local_fire_department' }}
          color={tc(INSIGHTS_COLORS.priorityHigh)}
        />
        <View>
          <Text style={styles.rhythmValue}>
            <CountUp value={streak} />
          </Text>
          {/* Only the number is big; what it counts goes underneath. */}
          <Text style={styles.rhythmLabel}>{streak === 1 ? 'Day Streak' : 'Days Streak'}</Text>
        </View>
      </View>
    </Animated.View>
  );
}

/** The page's padding each side, and the gap between two tiles in a row. */
const PAGE_PADDING = 16;
const TILE_GAP = 12;

/** As tall as a figure over its label (rhythmValue + rhythmLabel line heights). */
const ICON_WELL_SIZE = 40;

/** Half a row exactly: two cards side by side, and a lone one stays half. */
function useHalfTile() {
  const { width } = useWindowDimensions();
  return { width: (width - PAGE_PADDING * 2 - TILE_GAP) / 2 };
}

const STAT_TILES: {
  id: string;
  label: string;
  value: (figures: InsightsFigures) => number;
  suffix?: string;
  color: string;
  icon: IconNames;
}[] = [
  {
    id: 'total',
    label: 'Total Tasks',
    value: (figures) => figures.total,
    color: INSIGHTS_COLORS.accent,
    icon: { ios: 'checklist', android: 'checklist' },
  },
  {
    id: 'completed',
    label: 'Completed',
    value: (figures) => figures.completed,
    color: TONE.done,
    icon: { ios: 'checkmark.circle', android: 'check_circle' },
  },
  {
    id: 'rate',
    label: 'Completion Rate',
    value: (figures) => figures.completionRate,
    suffix: '%',
    color: TONE.inProgress,
    icon: { ios: 'chart.line.uptrend.xyaxis', android: 'trending_up' },
  },
  {
    id: 'missed',
    label: 'Missed Deadlines',
    value: (figures) => figures.missedDeadlines,
    color: TONE.blocked,
    icon: { ios: 'alarm', android: 'alarm_off' },
  },
];

function StatTiles({ figures, windowLabel }: { figures: InsightsFigures; windowLabel: string }) {
  const palette = useTheme();
  const tc = (color: string) => themeColor(palette, color);
  const styles = useThemedStyles(makeStyles);
  const half = useHalfTile();
  return (
    <View style={styles.tiles} accessibilityLabel={`Task figures for ${windowLabel}`}>
      {STAT_TILES.map((tile, index) => (
        <Animated.View
          key={tile.id}
          entering={FadeInDown.delay(100 + index * 60).duration(300)}
          style={[styles.tile, styles.figureCard, half]}>
          <IconWell icon={tile.icon} color={tc(tile.color)} />
          <View style={styles.flexShrink}>
            <Text style={[styles.rhythmValue, { color: tc(tile.color) }]}>
              <CountUp value={tile.value(figures)} />
              {tile.suffix ?? ''}
            </Text>
            <Text style={styles.rhythmLabel}>{tile.label}</Text>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

const SPOTLIGHT_ICON: Record<Spotlight['icon'], IconNames> = {
  up: { ios: 'chart.line.uptrend.xyaxis', android: 'trending_up' },
  down: { ios: 'chart.line.downtrend.xyaxis', android: 'trending_down' },
  steady: { ios: 'minus', android: 'remove' },
  trophy: { ios: 'trophy', android: 'emoji_events' },
  target: { ios: 'target', android: 'target' },
  idea: { ios: 'lightbulb', android: 'lightbulb' },
};

const SPOTLIGHT_COLOR: Record<Spotlight['tone'], string> = {
  good: INSIGHTS_COLORS.good,
  warn: TONE.blocked,
  neutral: INSIGHTS_COLORS.neutral,
  award: INSIGHTS_COLORS.priorityHigh,
  focus: TONE.inProgress,
  idea: INSIGHTS_COLORS.work,
};

/** The facts pulled out of the charts, a figure and a line each. */
function Spotlights({ spotlights }: { spotlights: Spotlight[] }) {
  const palette = useTheme();
  const tc = (color: string) => themeColor(palette, color);
  const styles = useThemedStyles(makeStyles);
  const half = useHalfTile();
  if (spotlights.length === 0) return null;
  return (
    <View style={styles.tiles} accessibilityLabel="Highlights">
      {spotlights.map((spotlight, index) => {
        const color = tc(SPOTLIGHT_COLOR[spotlight.tone]);
        const coloured = spotlight.tone === 'good' || spotlight.tone === 'warn';
        // What to work on and the suggestion read as sentences: a row each.
        const wide = spotlight.tone === 'focus' || spotlight.tone === 'idea';
        return (
          <Animated.View
            key={spotlight.id}
            entering={FadeInDown.delay(160 + index * 60).duration(300)}
            style={[styles.tile, styles.figureCard, wide ? styles.fullRow : half]}>
            <IconWell icon={SPOTLIGHT_ICON[spotlight.icon]} color={color} />
            <View style={styles.flexShrink}>
              {/* One line, shrinking to fit a half-width card ("Suggestion"). */}
              <Text
                style={[styles.rhythmValue, coloured && { color }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}>
                {spotlight.value}
              </Text>
              <Text style={styles.rhythmLabel}>{spotlight.caption}</Text>
            </View>
          </Animated.View>
        );
      })}
    </View>
  );
}

/** Things worth doing next; each row opens Daily Logs, where they're done. */
function FocusCard({ actions }: { actions: { id: string; title: string }[] }) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  return (
    <InsightsCard
      index={8}
      title="What to Focus On"
      titleIcon={{ ios: 'target', android: 'target' }}
      isEmpty={actions.length === 0}
      emptyMessage={INSIGHTS_FOCUS_EMPTY}>
      <View style={styles.focusList}>
        {actions.map((action, index) => (
          <Pressable
            key={action.id}
            onPress={() => router.navigate('/daily-logs')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.focusItem, pressed && styles.focusPressed]}>
            <Text style={styles.focusRank}>{index + 1}</Text>
            <Text style={styles.focusTitle}>{action.title}</Text>
            <Icon
              ios="chevron.right"
              android="chevron_right"
              size={15}
              color={light ? 'rgba(15, 23, 42, 0.468)' : 'rgba(255, 255, 255, 0.55)'}
            />
          </Pressable>
        ))}
      </View>
    </InsightsCard>
  );
}

function Verdict({ heading, items, color }: { heading: string; items: string[]; color: string }) {
  const styles = useThemedStyles(makeStyles);
  if (items.length === 0) return null;
  return (
    <View style={[styles.verdict, { borderLeftColor: color, backgroundColor: tint(color, 0.08) }]}>
      <Text style={[styles.verdictHeading, { color }]}>{heading}</Text>
      {items.map((item) => (
        <View key={item} style={styles.verdictItem}>
          <Text style={[styles.verdictBullet, { color }]}>•</Text>
          <Text style={styles.verdictText}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

const FIGURE_ICON: Record<FigureRowId, { icon: IconNames; color: string }> = {
  total: { icon: { ios: 'checklist', android: 'checklist' }, color: INSIGHTS_COLORS.neutral },
  completed: { icon: { ios: 'checkmark.square', android: 'check_box' }, color: TONE.done },
  'in-progress': { icon: { ios: 'doc.text', android: 'description' }, color: TONE.inProgress },
  'not-started': {
    icon: { ios: 'circle', android: 'radio_button_unchecked' },
    color: TONE.notStarted,
  },
  blocked: { icon: { ios: 'nosign', android: 'block' }, color: TONE.blocked },
  rate: { icon: { ios: 'target', android: 'target' }, color: INSIGHTS_COLORS.accent },
  'with-deadline': { icon: { ios: 'clock', android: 'schedule' }, color: INSIGHTS_COLORS.accent },
  missed: { icon: { ios: 'alarm', android: 'alarm_off' }, color: TONE.blocked },
  'active-days': {
    icon: { ios: 'calendar', android: 'date_range' },
    color: INSIGHTS_COLORS.neutral,
  },
  busiest: { icon: { ios: 'calendar', android: 'calendar_month' }, color: INSIGHTS_COLORS.neutral },
};

/** A count or a percentage counts up; a date is shown as it is. */
function FigureValue({ value }: { value: string }) {
  const match = /^(\d+)(%?)$/.exec(value);
  if (!match) return <>{value}</>;
  return (
    <>
      <CountUp value={Number(match[1])} />
      {match[2]}
    </>
  );
}

/** The Monthly Summary rows: one size for the label and its figure. */
const FIGURE_TEXT_SIZE = 15.4;

function SummaryFigures({ rows }: { rows: { id: FigureRowId; label: string; value: string }[] }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View>
      {rows.map((row, index) => {
        const { icon, color } = FIGURE_ICON[row.id];
        return (
          <View
            key={row.id}
            style={[styles.figure, index === rows.length - 1 && styles.figureLast]}>
            <View style={styles.figureLabel}>
              <View style={[styles.figureIcon, { backgroundColor: tint(color, 0.14) }]}>
                <Icon {...icon} size={16} color={color} />
              </View>
              <Text style={styles.figureLabelText}>{row.label}</Text>
            </View>
            <Text style={styles.figureValue}>
              <FigureValue value={row.value} />
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function LockedPanel() {
  const palette = useTheme();
  const tc = (color: string) => themeColor(palette, color);
  const styles = useThemedStyles(makeStyles);
  return (
    <Animated.View entering={FadeInDown.duration(340)} style={[styles.surface, styles.locked]}>
      <View style={styles.lockedIcon}>
        <Icon ios="lock" android="lock" size={28} color={tc(INSIGHTS_COLORS.accent)} />
      </View>
      <Text style={styles.lockedTitle} accessibilityRole="header">
        {INSIGHTS_LOCKED_TITLE}
      </Text>
      <Text style={styles.lockedBody}>{INSIGHTS_LOCKED_BODY}</Text>
      <View style={styles.perks}>
        {INSIGHTS_LOCKED_PERKS.map((perk) => (
          <View key={perk} style={styles.perk}>
            <Icon ios="checkmark" android="check" size={14} color={tc(INSIGHTS_COLORS.good)} />
            <Text style={styles.perkText}>{perk}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.lockedHint}>{INSIGHTS_LOCKED_HINT}</Text>
    </Animated.View>
  );
}

const makeStyles = (palette: Palette) => {
  const tc = (color: string) => themeColor(palette, color);
  const light = palette.name === 'light';
  return StyleSheet.create({
    flex: { flex: 1 },
    flexShrink: { flexShrink: 1, minWidth: 0 },
    filterRow: { flexDirection: 'row', gap: 6 },
    page: { padding: PAGE_PADDING, gap: 13.6, paddingBottom: 32 },
    pageCentered: { flexGrow: 1, justifyContent: 'center' },
    error: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: light ? '#dc2626' : '#f87171',
      textAlign: 'center',
    },
    surface: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
      backgroundColor: light ? 'rgba(241, 245, 249, 0.72)' : 'rgba(24, 24, 27, 0.72)',
      boxShadow: '0 8px 18px rgba(0, 0, 0, 0.22)',
    },

    card: { paddingTop: 16, paddingHorizontal: 18.4, paddingBottom: 17.6 },
    cardCompact: { paddingVertical: 13.6 },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 12,
      marginBottom: 13.6,
    },
    cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7.2 },
    cardTitle: {
      fontFamily: fonts.bold,
      fontSize: 17.3,
      lineHeight: 22.5,
      color: light ? '#1e293b' : '#ffffff',
    },
    cardSubtitle: {
      marginTop: 2.4,
      fontFamily: fonts.regular,
      fontSize: 13.8,
      lineHeight: 18.5,
      color: tc(MUTED),
    },
    // Level with the title, in the subtitle's size and colour.
    cardPeriod: {
      flexShrink: 0,
      fontFamily: fonts.regular,
      fontSize: 13.8,
      lineHeight: 22.5,
      color: tc(MUTED),
    },
    cardBody: { gap: 13.6 },
    empty: {
      paddingVertical: 24,
      textAlign: 'center',
      fontFamily: fonts.regular,
      fontSize: 15,
      color: tc(MUTED),
    },

    headline: {
      fontFamily: fonts.bold,
      fontSize: 20.5,
      lineHeight: 26.6,
      letterSpacing: -0.3,
      color: palette.text,
    },
    lead: {
      marginTop: 4,
      fontFamily: fonts.regular,
      fontSize: 15,
      lineHeight: 22.5,
      color: tc(MUTED),
    },
    leadFigure: { fontFamily: fonts.bold, color: palette.text },

    // Two square tiles to a row.
    tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: TILE_GAP },
    tile: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12.8,
      minHeight: 108,
      paddingVertical: 14.4,
      paddingHorizontal: 16,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
      backgroundColor: light ? 'rgba(241, 245, 249, 0.72)' : 'rgba(24, 24, 27, 0.72)',
      boxShadow: '0 8px 18px rgba(0, 0, 0, 0.22)',
    },

    iconWell: {
      width: ICON_WELL_SIZE,
      height: ICON_WELL_SIZE,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fullRow: { width: '100%' },
    // The cards under it, each laid out as one half of the rhythm tile.
    figureCard: {
      minHeight: 0,
      gap: 8,
      alignItems: 'center',
      paddingVertical: 9.6,
      paddingHorizontal: 14.4,
      borderWidth: 1.5,
    },
    rhythmTile: {
      minHeight: 0,
      gap: 0,
      paddingVertical: 9.6,
      paddingHorizontal: 14.4,
      borderWidth: 1.5,
    },
    rhythm: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 14.4 },
    rhythmSecond: {
      paddingLeft: 14.4,
      paddingRight: 0,
      borderLeftWidth: 1,
      borderLeftColor: tc(INSIGHTS_COLORS.gridLine),
    },
    rhythmValue: {
      fontFamily: fonts.bold,
      fontSize: 20.8,
      lineHeight: 24,
      letterSpacing: -0.4,
      color: palette.text,
    },
    rhythmLabel: { fontFamily: fonts.regular, fontSize: 12.3, lineHeight: 16, color: tc(MUTED) },

    focusList: { gap: 8 },
    focusItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      paddingVertical: 11,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: tc(INSIGHTS_COLORS.gridLine),
      backgroundColor: light ? 'rgba(15, 23, 42, 0.025)' : 'rgba(255, 255, 255, 0.03)',
    },
    focusPressed: {
      borderColor: 'rgba(139, 92, 246, 0.45)',
      backgroundColor: 'rgba(139, 92, 246, 0.1)',
    },
    focusRank: {
      width: 24,
      height: 24,
      overflow: 'hidden',
      borderRadius: 12,
      textAlign: 'center',
      lineHeight: 24,
      fontFamily: fonts.bold,
      fontSize: 12.5,
      color: tc(INSIGHTS_COLORS.accent),
      backgroundColor: tc(INSIGHTS_COLORS.accentSoft),
    },
    focusTitle: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 14.5,
      lineHeight: 20,
      color: palette.text,
    },

    verdicts: { gap: 8.8 },
    verdict: {
      paddingVertical: 8.8,
      paddingHorizontal: 11.2,
      borderLeftWidth: 2,
      borderTopRightRadius: 8,
      borderBottomRightRadius: 8,
    },
    verdictHeading: {
      fontFamily: fonts.bold,
      fontSize: 11.8,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
    },
    verdictItem: { flexDirection: 'row', gap: 7, marginTop: 3 },
    verdictBullet: { fontSize: 13.6, lineHeight: 19.7 },
    verdictText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 13.6,
      lineHeight: 19.7,
      color: tc(MUTED),
    },

    footnote: {
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: tc(INSIGHTS_COLORS.gridLine),
      textAlign: 'center',
      fontFamily: fonts.regular,
      fontSize: 13.1,
      color: tc(MUTED),
    },

    figure: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingVertical: 6.5,
      borderBottomWidth: 1,
      borderBottomColor: tc(INSIGHTS_COLORS.gridLine),
    },
    figureLast: { borderBottomWidth: 0 },
    figureLabel: { flexDirection: 'row', alignItems: 'center', gap: 9, flexShrink: 1 },
    figureIcon: {
      width: 28,
      height: 28,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // Label and figure the same size; the figure stands out by weight alone.
    figureLabelText: {
      fontFamily: fonts.regular,
      fontSize: FIGURE_TEXT_SIZE,
      color: light ? '#1e293b' : '#ffffff',
    },
    figureValue: {
      flexShrink: 1,
      textAlign: 'right',
      fontFamily: fonts.bold,
      fontSize: FIGURE_TEXT_SIZE,
      fontVariant: ['tabular-nums'],
      color: palette.text,
    },

    locked: {
      alignItems: 'center',
      gap: 12,
      paddingVertical: 32,
      paddingHorizontal: 28,
      borderRadius: 16,
    },
    lockedIcon: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: tc(INSIGHTS_COLORS.accentSoft),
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
      color: tc(MUTED),
      textAlign: 'center',
    },
    perks: { gap: 7, marginTop: 5, alignSelf: 'stretch' },
    perk: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    perkText: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 13.6,
      lineHeight: 19,
      color: palette.text,
    },
    lockedHint: {
      marginTop: 8,
      fontFamily: fonts.regular,
      fontSize: 12.5,
      color: light ? 'rgba(15, 23, 42, 0.468)' : 'rgba(255, 255, 255, 0.55)',
      textAlign: 'center',
    },
  });
};
