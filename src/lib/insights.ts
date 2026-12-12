// Ported from ksetaria-web: data/insights.js, utils/insights/insightsPeriods.js,
// insightsMetrics.js, insightsNarrative.js and summaryReport.js. Insights read
// daily logs only, in whole windows (a month of weeks, a year of months, every
// year on record), and every sentence is rule-based arithmetic on figures the
// charts beside it also show.

import { CategoryLabel, StatusLabel } from '@/lib/dailyLogs';
import { parseReminderTime } from '@/lib/reminders';
import { Priority, TaskStatus, type DailyLog, type DailyLogCategory } from '@/lib/types';
import { statusColors } from '@/theme';

// --- Constants -----------------------------------------------------------------

export type InsightsRange = 'week' | 'month' | 'year';

export const INSIGHTS_RANGE_OPTIONS: { value: InsightsRange; label: string }[] = [
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
];

/** data/monthYearFilters.js: the first year on record, and how far ahead tasks go. */
const FILTER_YEAR_START = 2026;
const FILTER_YEAR_AHEAD = 1;

export function insightsYearOptions(now = new Date()) {
  const start = Math.min(FILTER_YEAR_START, now.getFullYear());
  const end = now.getFullYear() + FILTER_YEAR_AHEAD;
  return Array.from({ length: end - start + 1 }, (_, index) => start + index);
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const getMonthLabel = (month: number) => MONTHS[Number(month) - 1] ?? '';

/** themes/noir: main-page.css statuses and priorities, insights.css the rest. */
export const INSIGHTS_COLORS = {
  accent: '#c4b5fd',
  accentSoft: 'rgba(124, 58, 237, 0.28)',
  good: '#4ade80',
  neutral: '#64748b',
  gridLine: 'rgba(255, 255, 255, 0.07)',
  priorityHigh: '#fbbf24',
  work: '#eab308',
};

/** Untouched to finished, so a stacked bar reads bottom-up as progress. */
export const INSIGHTS_STATUS_SERIES = [
  TaskStatus.NotStarted,
  TaskStatus.InProgress,
  TaskStatus.Blocked,
  TaskStatus.Done,
].map((status) => ({ status, label: StatusLabel[status], color: statusColors[status] }));

export const PRIORITY_UNSET = 0;

const PRIORITY_SERIES = [
  { key: Priority.Critical, label: 'Critical', color: '#f87171' },
  { key: Priority.High, label: 'High', color: '#fbbf24' },
  { key: Priority.Medium, label: 'Medium', color: '#60a5fa' },
  { key: Priority.Low, label: 'Low', color: '#4ade80' },
  // The unset rows get a bar of their own, or the breakdown stops adding up.
  { key: PRIORITY_UNSET, label: 'Unset', color: INSIGHTS_COLORS.neutral },
];

const CATEGORY_SERIES: { key: DailyLogCategory; label: string; color: string }[] = [
  { key: 'work_tasks', label: CategoryLabel.work_tasks, color: '#eab308' },
  { key: 'school_tasks', label: CategoryLabel.school_tasks, color: '#60a5fa' },
  { key: 'personal_tasks', label: CategoryLabel.personal_tasks, color: '#c084fc' },
];

export const INSIGHTS_LOADING_MESSAGE = 'Reading your daily logs...';
export const INSIGHTS_EMPTY_MESSAGE = 'No daily logs in this period yet.';
export const INSIGHTS_FOCUS_EMPTY = 'Nothing needs your attention in this period.';
export const INSIGHTS_LOCKED_TITLE = 'Insights & Summary is a Pro feature';
export const INSIGHTS_LOCKED_BODY =
  'Upgrade your Adventurer Pass to chart your daily logs over time and export a monthly task report.';
export const INSIGHTS_LOCKED_PERKS = [
  'Weekly, monthly and yearly task charts',
  'Completion rate, priority and task type breakdowns',
  'Downloadable monthly task reports',
];
export const INSIGHTS_LOCKED_HINT = 'Open the Adventurer Pass in the sidebar to upgrade.';

export const upcomingLabel = (noun: string, plural = false) =>
  `Upcoming ${noun}${plural ? 's' : ''}`;

// --- Periods -------------------------------------------------------------------

type DateParts = { year: number; monthIndex: number; day: number };

/** Read off the YYYY-MM-DD string, so a late-evening log never slips a day. */
export function readDateKeyParts(dateKey: string | undefined): DateParts | null {
  const value = String(dateKey ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  return {
    year: Number(value.slice(0, 4)),
    monthIndex: Number(value.slice(5, 7)) - 1,
    day: Number(value.slice(8, 10)),
  };
}

const endOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

type BucketBase = {
  key: string;
  label: string;
  subLabel: string;
  fullLabel: string;
  startDate: Date;
  endDate: Date;
};

export type Bucket = BucketBase & {
  /** Hasn't begun: drawn as "not yet", never as zero. */
  isFuture: boolean;
  isPartial: boolean;
};

export type InsightsPeriod = {
  range: InsightsRange;
  bucketNoun: 'week' | 'month' | 'year';
  buckets: Bucket[];
  activeKey: string | null;
  windowLabel: string;
  windowShortLabel: string;
  isInWindow: (parts: DateParts) => boolean;
  bucketKeyOf: (parts: DateParts) => string;
};

function markBucketTime(buckets: BucketBase[], now: Date): Bucket[] {
  return buckets.map((bucket) => ({
    ...bucket,
    isFuture: bucket.startDate > now,
    isPartial: bucket.startDate <= now && bucket.endDate > now,
  }));
}

/** The month's weeks as the calendar draws them: Sunday first, so week 1 is often short. */
function buildWeekBuckets(year: number, monthIndex: number): BucketBase[] {
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const days = new Date(year, monthIndex + 1, 0).getDate();
  const weekCount = Math.ceil((firstWeekday + days) / 7);
  return Array.from({ length: weekCount }, (_, weekIndex) => {
    const startDay = Math.max(1, weekIndex * 7 - firstWeekday + 1);
    const endDay = Math.min(days, (weekIndex + 1) * 7 - firstWeekday);
    return {
      key: `w${weekIndex + 1}`,
      label: `W${weekIndex + 1}`,
      subLabel: startDay === endDay ? `${startDay}` : `${startDay}–${endDay}`,
      fullLabel: `Week ${weekIndex + 1} of ${getMonthLabel(monthIndex + 1)} ${year}`,
      startDate: new Date(year, monthIndex, startDay),
      endDate: endOfDay(new Date(year, monthIndex, endDay)),
    };
  });
}

/** From the first year on record to the year ahead, so no year with data is hidden. */
function getYearSpan(selectedYear: number, rows: DailyLog[], now: Date) {
  const years = rows
    .map((row) => readDateKeyParts(row.date)?.year)
    .filter((year): year is number => Number.isFinite(year));
  return {
    startYear: Math.min(FILTER_YEAR_START, selectedYear, now.getFullYear(), ...years),
    endYear: Math.max(
      FILTER_YEAR_START,
      selectedYear,
      now.getFullYear() + FILTER_YEAR_AHEAD,
      ...years
    ),
  };
}

export function buildInsightsPeriod({
  range,
  month,
  year,
  rows,
  now,
}: {
  range: InsightsRange;
  month: number;
  year: number;
  rows: DailyLog[];
  now: Date;
}): InsightsPeriod {
  const monthIndex = month - 1;

  if (range === 'year') {
    const { startYear, endYear } = getYearSpan(year, rows, now);
    const buckets: BucketBase[] = [];
    for (let bucketYear = startYear; bucketYear <= endYear; bucketYear += 1) {
      buckets.push({
        key: String(bucketYear),
        label: String(bucketYear),
        subLabel: '',
        fullLabel: String(bucketYear),
        startDate: new Date(bucketYear, 0, 1),
        endDate: endOfDay(new Date(bucketYear, 11, 31)),
      });
    }
    const label = startYear === endYear ? String(startYear) : `${startYear}–${endYear}`;
    return {
      range,
      bucketNoun: 'year',
      buckets: markBucketTime(buckets, now),
      activeKey: String(year),
      windowLabel: label,
      windowShortLabel: label,
      isInWindow: (parts) => parts.year >= startYear && parts.year <= endYear,
      bucketKeyOf: (parts) => String(parts.year),
    };
  }

  if (range === 'month') {
    const buckets = MONTHS.map((name, index) => ({
      key: String(index + 1),
      label: name.slice(0, 3),
      subLabel: '',
      fullLabel: `${name} ${year}`,
      startDate: new Date(year, index, 1),
      endDate: endOfDay(new Date(year, index + 1, 0)),
    }));
    return {
      range,
      bucketNoun: 'month',
      buckets: markBucketTime(buckets, now),
      activeKey: String(month),
      windowLabel: String(year),
      windowShortLabel: String(year),
      isInWindow: (parts) => parts.year === year,
      bucketKeyOf: (parts) => String(parts.monthIndex + 1),
    };
  }

  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  return {
    range: 'week',
    bucketNoun: 'week',
    buckets: markBucketTime(buildWeekBuckets(year, monthIndex), now),
    activeKey: null,
    windowLabel: `${getMonthLabel(month)} ${year}`,
    windowShortLabel: getMonthLabel(month),
    isInWindow: (parts) => parts.year === year && parts.monthIndex === monthIndex,
    bucketKeyOf: (parts) => `w${Math.floor((firstWeekday + parts.day - 1) / 7) + 1}`,
  };
}

/** A summary covers only a month that has ended. */
export function isSummaryMonthAvailable(month: number, year: number, now: Date) {
  if (year !== now.getFullYear()) return year < now.getFullYear();
  return month < now.getMonth() + 1;
}

/** The latest month a summary can cover: the one before this one. */
export function getLatestSummaryMonth(now: Date) {
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return { month: previous.getMonth() + 1, year: previous.getFullYear() };
}

// --- Metrics -------------------------------------------------------------------

const toPercent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

export function selectRowsInWindow(rows: DailyLog[], period: InsightsPeriod) {
  return rows.filter((row) => {
    const parts = readDateKeyParts(row.date);
    return parts ? period.isInWindow(parts) : false;
  });
}

type StatusCounts = Record<number, number>;

function countByStatus(rows: DailyLog[]): StatusCounts {
  const counts: StatusCounts = Object.fromEntries(
    INSIGHTS_STATUS_SERIES.map(({ status }) => [status, 0])
  );
  for (const row of rows) {
    const status = Number(row.status) || TaskStatus.NotStarted;
    if (counts[status] != null) counts[status] += 1;
  }
  return counts;
}

export type StatusSegment = (typeof INSIGHTS_STATUS_SERIES)[number] & {
  count: number;
  ratio: number;
};

export function buildStatusSegments(rows: DailyLog[]): StatusSegment[] {
  const counts = countByStatus(rows);
  return INSIGHTS_STATUS_SERIES.map((series) => ({
    ...series,
    count: counts[series.status],
    ratio: rows.length > 0 ? counts[series.status] / rows.length : 0,
  }));
}

export type SeriesBucket = Bucket & {
  total: number;
  counts: StatusCounts;
  completionRate: number;
  isActive: boolean;
};

export type BucketSeries = { buckets: SeriesBucket[]; maxTotal: number };

/** One stacked column per bucket; empty buckets stay, as gaps are part of the story. */
export function buildBucketSeries(rows: DailyLog[], period: InsightsPeriod): BucketSeries {
  const byBucket = new Map(
    period.buckets.map((bucket) => [bucket.key, { ...bucket, total: 0, counts: countByStatus([]) }])
  );
  for (const row of rows) {
    const parts = readDateKeyParts(row.date);
    if (!parts || !period.isInWindow(parts)) continue;
    const bucket = byBucket.get(period.bucketKeyOf(parts));
    if (!bucket) continue;
    const status = Number(row.status) || TaskStatus.NotStarted;
    if (bucket.counts[status] != null) bucket.counts[status] += 1;
    bucket.total += 1;
  }
  const buckets = [...byBucket.values()].map((bucket) => ({
    ...bucket,
    isActive: period.activeKey != null && bucket.key === period.activeKey,
    completionRate: toPercent(bucket.counts[TaskStatus.Done], bucket.total),
  }));
  return { buckets, maxTotal: Math.max(0, ...buckets.map((bucket) => bucket.total)) };
}

export type BreakdownEntry = {
  key: number | string;
  label: string;
  color: string;
  count: number;
  ratio: number;
};

function buildBreakdown<K extends number | string>(
  rows: DailyLog[],
  series: { key: K; label: string; color: string }[],
  keyOf: (row: DailyLog) => K
): BreakdownEntry[] {
  const counts = new Map<K, number>(series.map((entry) => [entry.key, 0]));
  for (const row of rows) {
    const key = keyOf(row);
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return series.map((entry) => ({
    ...entry,
    count: counts.get(entry.key) ?? 0,
    ratio: rows.length > 0 ? (counts.get(entry.key) ?? 0) / rows.length : 0,
  }));
}

export function buildPriorityBreakdown(rows: DailyLog[]) {
  return buildBreakdown(
    rows,
    PRIORITY_SERIES as { key: number; label: string; color: string }[],
    (row) => Number(row.priority) || 0
  );
}

export function buildCategoryBreakdown(rows: DailyLog[]) {
  return buildBreakdown(
    rows,
    CATEGORY_SERIES,
    (row) =>
      (CATEGORY_SERIES.some((entry) => entry.key === row.category)
        ? row.category
        : 'work_tasks') as DailyLogCategory
  );
}

const DAY_MS = 86_400_000;

function toDate(dateKey: string) {
  const parts = readDateKeyParts(dateKey);
  return parts ? new Date(parts.year, parts.monthIndex, parts.day) : null;
}

/** Runs of days with tasks; the run ending on the last active day is "live" through tomorrow. */
function buildStreaks(dateKeys: string[], now: Date) {
  const sorted = [...dateKeys].sort();
  let longest = 0;
  let run = 0;
  let previous: Date | null = null;
  for (const dateKey of sorted) {
    const day = toDate(dateKey);
    if (!day) continue;
    run = previous && day.getTime() - previous.getTime() === DAY_MS ? run + 1 : 1;
    previous = day;
    longest = Math.max(longest, run);
  }
  const lastActive = sorted.length > 0 ? toDate(sorted[sorted.length - 1]) : null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const since = lastActive ? Math.round((today.getTime() - lastActive.getTime()) / DAY_MS) : null;
  return { longestStreak: longest, endingStreak: run, isStreakLive: since === 0 || since === 1 };
}

function findBusiestDay(rows: DailyLog[], now: Date) {
  const byDate = new Map<string, number>();
  for (const row of rows) {
    const dateKey = String(row.date ?? '').trim();
    if (dateKey) byDate.set(dateKey, (byDate.get(dateKey) ?? 0) + 1);
  }
  let busiest = { dateKey: '', count: 0 };
  byDate.forEach((count, dateKey) => {
    // Ties go to the earlier date, so the figure stays put.
    if (count > busiest.count || (count === busiest.count && dateKey < busiest.dateKey)) {
      busiest = { dateKey, count };
    }
  });
  return { ...busiest, activeDays: byDate.size, ...buildStreaks([...byDate.keys()], now) };
}

export type InsightsFigures = ReturnType<typeof buildInsightsFigures>;

export function buildInsightsFigures(rows: DailyLog[], now: Date) {
  const counts = countByStatus(rows);
  const total = rows.length;
  const completed = counts[TaskStatus.Done];
  const busiest = findBusiestDay(rows, now);
  return {
    total,
    notStarted: counts[TaskStatus.NotStarted],
    inProgress: counts[TaskStatus.InProgress],
    blocked: counts[TaskStatus.Blocked],
    completed,
    remaining: total - completed,
    completionRate: toPercent(completed, total),
    withDeadline: rows.filter((row) => Boolean(parseReminderTime(row.deadline))).length,
    // A passed deadline on a task that isn't done; no deadline, nothing missed.
    missedDeadlines: rows.filter((row) => {
      if (Number(row.status) === TaskStatus.Done) return false;
      const deadline = parseReminderTime(row.deadline);
      return Boolean(deadline) && (deadline as Date).getTime() < now.getTime();
    }).length,
    activeDays: busiest.activeDays,
    longestStreak: busiest.longestStreak,
    endingStreak: busiest.endingStreak,
    isStreakLive: busiest.isStreakLive,
    busiestDateKey: busiest.dateKey,
    busiestDayCount: busiest.count,
  };
}

function findBestBucket(buckets: SeriesBucket[]) {
  return buckets.reduce<SeriesBucket | null>((best, bucket) => {
    if (bucket.isFuture || bucket.total === 0) return best;
    return !best || bucket.completionRate > best.completionRate ? bucket : best;
  }, null);
}

function findCompletionTrend(buckets: SeriesBucket[]) {
  const comparable = buckets.filter((bucket) => !bucket.isFuture && bucket.total > 0);
  if (comparable.length < 2) return null;
  const current = comparable[comparable.length - 1];
  const previous = comparable[comparable.length - 2];
  return { current, previous, delta: current.completionRate - previous.completionRate };
}

// --- Narrative -----------------------------------------------------------------

const pluralize = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

type Stage = 'start' | 'middle' | 'ended';

/** How far through its window the reader is: only its first third is its "start". */
function findWindowStage(buckets: Bucket[], now: Date): Stage {
  if (buckets.length === 0) return 'ended';
  const start = buckets[0].startDate.getTime();
  const end = buckets[buckets.length - 1].endDate.getTime();
  if (now.getTime() > end) return 'ended';
  const span = end - start;
  const elapsed = span > 0 ? (now.getTime() - start) / span : 1;
  return elapsed < 1 / 3 ? 'start' : 'middle';
}

const HEADLINES: Record<Stage, ((window: string) => string)[]> = {
  start: [
    (w) => `Strong start to ${w}`,
    (w) => `Good start to ${w}`,
    (w) => `Steady start to ${w}`,
    (w) => `Slow start to ${w}`,
  ],
  middle: [
    (w) => `A strong ${w} so far`,
    (w) => `Good progress in ${w}`,
    (w) => `Steady going in ${w}`,
    (w) => `Plenty still open in ${w}`,
  ],
  ended: [
    (w) => `A strong ${w}`,
    (w) => `A solid ${w}`,
    (w) => `A mixed ${w}`,
    (w) => `A slow ${w}`,
  ],
};

function headlineFor(rate: number, total: number, stage: Stage, windowLabel: string) {
  if (total === 0) {
    return stage === 'ended'
      ? `Nothing logged in ${windowLabel}`
      : `Nothing logged in ${windowLabel} yet`;
  }
  const band = rate >= 80 ? 0 : rate >= 60 ? 1 : rate >= 35 ? 2 : 3;
  return HEADLINES[stage][band](windowLabel);
}

/** "Week 1", "September", "2026": the card around it already names the window. */
function shortBucketLabel(bucket: Bucket) {
  const withoutParent = bucket.fullLabel.replace(/ of .*$/, '');
  return withoutParent.replace(/\s+\d{4}$/, '') || withoutParent;
}

/** The task type named for the life behind it, for advice. */
const CATEGORY_VOICE: Record<string, string> = {
  work_tasks: 'work',
  school_tasks: 'study',
  personal_tasks: 'yourself',
};

const MIN_ROWS_FOR_BALANCE = 8;
const NEGLECTED_RATIO = 0.15;

type Imbalance = {
  leader: BreakdownEntry;
  share: number;
  names: string;
  isEmpty: boolean;
};

/** One type has taken the window and another has almost nothing; null when balanced. */
function findCategoryImbalance(breakdown: BreakdownEntry[]): Imbalance | null {
  const entries = breakdown.filter((entry) => CATEGORY_VOICE[entry.key]);
  const total = entries.reduce((sum, entry) => sum + entry.count, 0);
  if (total < MIN_ROWS_FOR_BALANCE) return null;
  const [leader] = [...entries].sort((left, right) => right.count - left.count);
  const neglected = entries.filter(
    (entry) => entry !== leader && entry.count / total <= NEGLECTED_RATIO
  );
  if (neglected.length === 0) return null;
  const names = neglected.map((entry) => CATEGORY_VOICE[entry.key]);
  return {
    leader,
    share: Math.round((leader.count / total) * 100),
    names: names.length > 1 ? `${names[0]} and ${names[1]}` : names[0],
    isEmpty: neglected.every((entry) => entry.count === 0),
  };
}

const balanceSuggestion = (imbalance: Imbalance) =>
  `${imbalance.leader.label} is ${imbalance.share}% of your tasks — make room for ${imbalance.names}.`;

/** Blocked work first: it's the one state that doing more can't fix. */
function buildSuggestion(
  figures: InsightsFigures,
  priorityBreakdown: BreakdownEntry[],
  categoryBreakdown: BreakdownEntry[]
) {
  const unset = priorityBreakdown.find((entry) => entry.key === PRIORITY_UNSET);
  const imbalance = findCategoryImbalance(categoryBreakdown);
  if (figures.total === 0) return '';
  if (figures.blocked > 0)
    return `${pluralize(figures.blocked, 'task')} blocked — clear those first.`;
  if (figures.missedDeadlines > 0) {
    return `${pluralize(figures.missedDeadlines, 'deadline')} passed — reschedule or close them.`;
  }
  if (imbalance) return balanceSuggestion(imbalance);
  if (figures.remaining >= 5) {
    return `${figures.remaining} still open — clear a few before adding more.`;
  }
  if (unset && figures.total >= 5 && unset.ratio >= 0.5) {
    return `${unset.count} of ${figures.total} have no priority — set the ones that matter.`;
  }
  return 'Nothing blocked, no deadlines passed.';
}

export type SpotlightIcon = 'up' | 'down' | 'steady' | 'trophy' | 'target' | 'idea';
export type SpotlightTone = 'good' | 'warn' | 'neutral' | 'award' | 'focus' | 'idea';
export type Spotlight = {
  id: string;
  icon: SpotlightIcon;
  tone: SpotlightTone;
  value: string;
  caption: string;
};

export type InsightsNarrative = {
  headline: string;
  /** Figures marked with {braces}, drawn bold. */
  lead: string;
  spotlights: Spotlight[];
};

export function buildInsightsNarrative({
  figures,
  bucketSeries,
  categoryBreakdown,
  priorityBreakdown,
  period,
  now,
}: {
  figures: InsightsFigures;
  bucketSeries: BucketSeries;
  categoryBreakdown: BreakdownEntry[];
  priorityBreakdown: BreakdownEntry[];
  period: InsightsPeriod;
  now: Date;
}): InsightsNarrative {
  const stage = findWindowStage(period.buckets, now);
  const imbalance = findCategoryImbalance(categoryBreakdown);
  const suggestion = buildSuggestion(figures, priorityBreakdown, categoryBreakdown);
  // When something urgent takes the suggestion, the focus tile carries the nudge.
  const categoryNudge =
    imbalance && suggestion !== balanceSuggestion(imbalance)
      ? `make room for ${imbalance.names}`
      : '';

  const lead =
    figures.total === 0
      ? 'Nothing logged in this period yet.'
      : `{${figures.completed}} of {${figures.total}} tasks done${
          stage !== 'ended' ? ' so far' : ''
        } · {${figures.completionRate}%} completion rate.`;

  const spotlights: Spotlight[] = [];
  if (figures.total > 0) {
    const trend = findCompletionTrend(bucketSeries.buckets);
    const best = findBestBucket(bucketSeries.buckets);
    const noun = period.bucketNoun;
    const topCategory = [...categoryBreakdown].sort((left, right) => right.count - left.count)[0];

    if (trend) {
      const rising = trend.delta > 0;
      const flat = trend.delta === 0;
      spotlights.push({
        id: 'trend',
        icon: flat ? 'steady' : rising ? 'up' : 'down',
        tone: flat ? 'neutral' : rising ? 'good' : 'warn',
        value: flat ? 'Steady' : `${rising ? '+' : '−'}${Math.abs(trend.delta)}%`,
        caption: flat
          ? `vs last ${noun}`
          : `vs last ${noun} · ${trend.previous.completionRate} → ${trend.current.completionRate}%`,
      });
    }
    if (best) {
      spotlights.push({
        id: 'best',
        icon: 'trophy',
        tone: 'award',
        value: shortBucketLabel(best),
        caption: `Best ${noun} · ${best.completionRate}% done`,
      });
    }
    if (topCategory && topCategory.count > 0) {
      const share = Math.round(topCategory.ratio * 100);
      spotlights.push({
        id: 'focus',
        icon: 'target',
        tone: 'focus',
        value: topCategory.label,
        caption: categoryNudge
          ? `${share}% of tasks · ${categoryNudge}`
          : `Main focus · ${share}% of tasks`,
      });
    }
    if (suggestion) {
      spotlights.push({
        id: 'suggestion',
        icon: 'idea',
        tone: 'idea',
        value: 'Suggestion',
        caption: suggestion,
      });
    }
  }

  return {
    headline: `${headlineFor(figures.completionRate, figures.total, stage, period.windowShortLabel)}.`,
    lead,
    spotlights,
  };
}

/** Three things to do next, finishing started work first; a lopsided window keeps the last slot. */
export function buildFocusActions(
  figures: InsightsFigures,
  priorityBreakdown: BreakdownEntry[],
  categoryBreakdown: BreakdownEntry[]
) {
  const unset = priorityBreakdown.find((entry) => entry.key === PRIORITY_UNSET);
  const imbalance = findCategoryImbalance(categoryBreakdown);
  const candidates = [
    figures.blocked > 0
      ? { id: 'blocked', title: `Unblock ${pluralize(figures.blocked, 'task')}` }
      : null,
    figures.inProgress > 0
      ? { id: 'in-progress', title: `Finish ${pluralize(figures.inProgress, 'task')} in progress` }
      : null,
    figures.missedDeadlines > 0
      ? {
          id: 'missed',
          title: `Reschedule ${pluralize(figures.missedDeadlines, 'passed deadline')}`,
        }
      : null,
    figures.notStarted > 0
      ? { id: 'not-started', title: `Start ${pluralize(figures.notStarted, 'task')} not begun` }
      : null,
    unset && unset.count > 0
      ? { id: 'priority', title: `Add priorities to ${pluralize(unset.count, 'task')}` }
      : null,
  ].filter((entry) => entry != null);
  if (imbalance) {
    return [
      ...candidates.slice(0, 2),
      { id: 'balance', title: `Make room for ${imbalance.names}` },
    ];
  }
  return candidates.slice(0, 3);
}

// --- The monthly summary -------------------------------------------------------

export type SummaryReport = {
  periodLabel: string;
  figures: InsightsFigures;
  categoryBreakdown: BreakdownEntry[];
  priorityBreakdown: BreakdownEntry[];
  taskCount: number;
};

export function buildSummaryReport(
  rows: DailyLog[],
  month: number,
  year: number,
  now: Date
): SummaryReport {
  const monthRows = rows.filter((row) => {
    const parts = readDateKeyParts(row.date);
    return parts ? parts.year === year && parts.monthIndex === month - 1 : false;
  });
  return {
    periodLabel: `${getMonthLabel(month)} ${year}`,
    figures: buildInsightsFigures(monthRows, now),
    categoryBreakdown: buildCategoryBreakdown(monthRows),
    priorityBreakdown: buildPriorityBreakdown(monthRows),
    taskCount: monthRows.length,
  };
}

/** A finished month's two lists: what went well, and what could improve. */
export function buildSummaryNarrative(report: SummaryReport) {
  const { figures, categoryBreakdown, priorityBreakdown } = report;
  if (figures.total === 0) return { wentWell: [] as string[], couldImprove: [] as string[] };
  const unset = priorityBreakdown.find((entry) => entry.key === PRIORITY_UNSET);
  const imbalance = findCategoryImbalance(categoryBreakdown);
  const wentWell = [
    figures.completionRate >= 70 ? `High completion rate — ${figures.completionRate}%` : '',
    figures.blocked === 0 ? 'Nothing was left blocked' : '',
    figures.withDeadline > 0 && figures.missedDeadlines === 0 ? 'Every deadline was met' : '',
    figures.longestStreak >= 3 ? `${figures.longestStreak}-day activity streak` : '',
  ].filter(Boolean);
  const couldImprove = [
    imbalance
      ? `${imbalance.share}% went to ${imbalance.leader.label}, ${
          imbalance.isEmpty ? 'none' : 'little'
        } to ${imbalance.names}`
      : '',
    figures.remaining > 0 ? `${pluralize(figures.remaining, 'task')} left unfinished` : '',
    unset && unset.count > 0 ? `${pluralize(unset.count, 'task')} had no priority set` : '',
    figures.missedDeadlines > 0
      ? `${pluralize(figures.missedDeadlines, 'deadline')} passed unfinished`
      : '',
    figures.blocked > 0 ? `${pluralize(figures.blocked, 'task')} stayed blocked` : '',
  ].filter(Boolean);
  return { wentWell: wentWell.slice(0, 3), couldImprove: couldImprove.slice(0, 3) };
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function ordinal(day: number) {
  const teen = day % 100;
  if (teen >= 11 && teen <= 13) return `${day}th`;
  return `${day}${['th', 'st', 'nd', 'rd'][day % 10] ?? 'th'}`;
}

/** "7th August (Monday)" */
function formatBusiestDay(dateKey: string) {
  const parts = readDateKeyParts(dateKey);
  if (!parts) return '—';
  const weekday = WEEKDAYS[new Date(parts.year, parts.monthIndex, parts.day).getDay()];
  return `${ordinal(parts.day)} ${getMonthLabel(parts.monthIndex + 1)} (${weekday})`;
}

export type FigureRowId =
  | 'total'
  | 'completed'
  | 'in-progress'
  | 'not-started'
  | 'blocked'
  | 'rate'
  | 'with-deadline'
  | 'missed'
  | 'active-days'
  | 'busiest';

export function buildSummaryFigureRows({
  figures,
}: SummaryReport): { id: FigureRowId; label: string; value: string }[] {
  return [
    { id: 'total', label: 'Total Tasks', value: String(figures.total) },
    { id: 'completed', label: 'Completed', value: String(figures.completed) },
    { id: 'in-progress', label: 'In Progress', value: String(figures.inProgress) },
    { id: 'not-started', label: 'Not Started', value: String(figures.notStarted) },
    { id: 'blocked', label: 'Blocked', value: String(figures.blocked) },
    { id: 'rate', label: 'Completion Rate', value: `${figures.completionRate}%` },
    { id: 'with-deadline', label: 'With a Deadline', value: String(figures.withDeadline) },
    { id: 'missed', label: 'Missed Deadlines', value: String(figures.missedDeadlines) },
    { id: 'active-days', label: 'Days with Tasks', value: String(figures.activeDays) },
    { id: 'busiest', label: 'Busiest Day', value: formatBusiestDay(figures.busiestDateKey) },
  ];
}

/** Insights are Pro and above, as the web gates them. */
export { hasRoutinesAccess as hasInsightsAccess } from '@/lib/routines';
