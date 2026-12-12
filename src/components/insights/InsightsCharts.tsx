import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';

import { Text } from '@/components/ui';
import {
  INSIGHTS_COLORS,
  INSIGHTS_STATUS_SERIES,
  upcomingLabel,
  type BreakdownEntry,
  type SeriesBucket,
  type StatusSegment,
} from '@/lib/insights';
import { fonts, type Palette, themeColor } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * The Insights page's charts, after ksetaria-web's charts/StatusBarChart,
 * CompletionTrendChart and BreakdownBars and the Home donut, at phone width
 * (insights.css max-width 760px). A bucket that hasn't begun is marked "--"
 * and drawn as a dashed slot, never as a zero.
 */

export const MUTED = 'rgba(226, 232, 240, 0.72)';
const FAINT = 'rgba(255, 255, 255, 0.55)';
const UPCOMING_MARK = '--';

/** A figure that counts up to where it landed, as the web's useCountUp. */
export function useCountUp(target: number, duration = 700) {
  const [shown, setShown] = useState(0);
  const fromRef = useRef(0);
  useEffect(() => {
    const from = fromRef.current;
    const started = Date.now();
    let frame = requestAnimationFrame(function step() {
      const progress = Math.min(1, (Date.now() - started) / duration);
      const eased = 1 - (1 - progress) ** 3;
      const value = Math.round(from + (target - from) * eased);
      fromRef.current = value;
      setShown(value);
      if (progress < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return shown;
}

export function CountUp({ value }: { value: number }) {
  return <>{useCountUp(value)}</>;
}

// --- Tasks by status ------------------------------------------------------------

const NICE_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];

/** Whole, round task steps, so the axis never reads "2.5 tasks" or 8/16/24. */
function axisTicks(maxTotal: number) {
  if (maxTotal <= 0) return [0];
  const rough = maxTotal / 4;
  const step = NICE_STEPS.find((candidate) => candidate >= rough) ?? Math.ceil(rough);
  const top = step * Math.ceil(maxTotal / step);
  const ticks: number[] = [];
  for (let value = 0; value <= top; value += step) ticks.push(value);
  return ticks;
}

const BAR_LABEL_HEIGHT = 28;

export function StatusBarChart({
  buckets,
  maxTotal,
  bucketNoun,
}: {
  buckets: SeriesBucket[];
  maxTotal: number;
  bucketNoun: string;
}) {
  const palette = useTheme();
  const tc = (color: string) => themeColor(palette, color);
  const styles = useThemedStyles(makeStyles);
  const ticks = axisTicks(maxTotal);
  const axisMax = ticks[ticks.length - 1] || 1;
  // A key only for the statuses the chart actually draws.
  const legend = INSIGHTS_STATUS_SERIES.filter((series) =>
    buckets.some((bucket) => bucket.counts[series.status] > 0)
  );

  return (
    <View style={styles.bars}>
      <View style={styles.barsPlot}>
        <View style={[styles.axis, { paddingBottom: BAR_LABEL_HEIGHT }]}>
          {[...ticks].reverse().map((tick) => (
            <Text key={tick} style={styles.axisTick}>
              {tick}
            </Text>
          ))}
        </View>
        <View style={styles.barsGrid}>
          <View style={[styles.gridlines, { bottom: BAR_LABEL_HEIGHT }]} pointerEvents="none">
            {ticks.map((tick) => (
              <View key={tick} style={styles.gridline} />
            ))}
          </View>
          <View style={styles.track}>
            {buckets.map((bucket, index) => (
              <View
                key={bucket.key}
                style={styles.column}
                accessible
                accessibilityLabel={barLabel(bucket, bucketNoun)}>
                <View style={styles.stackArea}>
                  <Text style={[styles.barCount, bucket.isFuture && styles.faint]}>
                    {bucket.isFuture ? UPCOMING_MARK : bucket.total || ''}
                  </Text>
                  {bucket.isFuture ? (
                    <View style={styles.pending} />
                  ) : (
                    <Animated.View
                      entering={FadeInDown.delay(300 + index * 60).duration(420)}
                      style={[
                        styles.stack,
                        { height: `${(bucket.total / axisMax) * 100}%` },
                        bucket.isActive && styles.stackActive,
                      ]}>
                      {INSIGHTS_STATUS_SERIES.map(({ status, color }) =>
                        bucket.counts[status] > 0 ? (
                          <View
                            key={status}
                            style={[
                              styles.segment,
                              { flexGrow: bucket.counts[status], backgroundColor: color },
                            ]}
                          />
                        ) : null
                      )}
                    </Animated.View>
                  )}
                </View>
                <Text
                  style={[
                    styles.barLabel,
                    bucket.isActive && styles.labelActive,
                    bucket.isFuture && styles.future,
                  ]}
                  numberOfLines={1}>
                  {bucket.label}
                </Text>
              </View>
            ))}
          </View>
        </View>
      </View>
      {legend.length > 0 ? (
        <View style={styles.barsLegend}>
          {legend.map((series) => (
            <View key={series.status} style={styles.legendInline}>
              <View style={[styles.swatch, { backgroundColor: tc(series.color) }]} />
              <Text style={styles.legendInlineText}>{series.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function barLabel(bucket: SeriesBucket, noun: string) {
  if (bucket.isFuture) return `${bucket.fullLabel} — ${upcomingLabel(noun)}`;
  const parts = INSIGHTS_STATUS_SERIES.filter((series) => bucket.counts[series.status] > 0).map(
    (series) => `${series.label} ${bucket.counts[series.status]}`
  );
  if (parts.length === 0) return `${bucket.fullLabel}: no tasks`;
  return `${bucket.fullLabel}: ${bucket.total} · ${parts.join(', ')}`;
}

// --- Completion rate ------------------------------------------------------------

const TREND_HEIGHT = 140;
const TREND_GUTTER = 34;

export function CompletionTrendChart({
  buckets,
  bucketNoun,
}: {
  buckets: SeriesBucket[];
  bucketNoun: string;
}) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  const [width, setWidth] = useState(0);
  // Each point sits over the middle of its label below.
  const xFor = (index: number) => ((index + 0.5) / Math.max(1, buckets.length)) * width;
  const yFor = (rate: number) => TREND_HEIGHT - (rate / 100) * TREND_HEIGHT;
  // The line stops at the last bucket that has run; the rest sit past a divider.
  const points = buckets
    .map((bucket, index) => ({ bucket, index }))
    .filter(({ bucket }) => !bucket.isFuture)
    .map(({ bucket, index }) => ({ x: xFor(index), y: yFor(bucket.completionRate), bucket }));
  const firstFuture = buckets.findIndex((bucket) => bucket.isFuture);
  const dividerX = firstFuture > 0 ? (xFor(firstFuture - 1) + xFor(firstFuture)) / 2 : null;
  const line = points.map((point, index) => `${index ? 'L' : 'M'}${point.x} ${point.y}`).join(' ');
  const area =
    points.length > 1
      ? `${line} L${points[points.length - 1].x} ${TREND_HEIGHT} L${points[0].x} ${TREND_HEIGHT} Z`
      : '';

  return (
    <View>
      <View style={styles.trendPlot} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        <View style={styles.trendGrid} pointerEvents="none">
          {[100, 75, 50, 25, 0].map((tick) => (
            <View key={tick} style={styles.gridline}>
              <Text style={styles.trendTick}>{tick}%</Text>
            </View>
          ))}
        </View>
        {dividerX != null ? (
          <>
            <View style={[styles.divider, { left: dividerX }]} />
            <Text style={[styles.upcomingTag, { left: dividerX + 5 }]} numberOfLines={1}>
              {upcomingLabel(bucketNoun, true)}
            </Text>
          </>
        ) : null}
        {width > 0 ? (
          <Animated.View entering={FadeIn.delay(300).duration(500)} style={StyleSheet.absoluteFill}>
            <Svg width={width} height={TREND_HEIGHT} style={styles.overflow}>
              {area ? <Path d={area} fill="rgba(124, 58, 237, 0.22)" /> : null}
              {line ? (
                <Path
                  d={line}
                  fill="none"
                  stroke={light ? '#7c3aed' : '#a78bfa'}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
              {points.map(({ x, y, bucket }) => (
                <Circle
                  key={bucket.key}
                  cx={x}
                  cy={y}
                  r={bucket.isPartial ? 3.5 : 4.5}
                  stroke={
                    bucket.isPartial
                      ? light
                        ? '#7c3aed'
                        : '#a78bfa'
                      : light
                        ? '#f8fafc'
                        : '#18181b'
                  }
                  strokeWidth={2}
                  fill={
                    bucket.isPartial
                      ? light
                        ? '#f8fafc'
                        : '#18181b'
                      : bucket.isActive
                        ? light
                          ? '#6d28d9'
                          : '#ddd6fe'
                        : light
                          ? '#7c3aed'
                          : '#a78bfa'
                  }
                />
              ))}
            </Svg>
          </Animated.View>
        ) : null}
      </View>
      <View style={styles.trendLabels}>
        {buckets.map((bucket) => (
          <View
            key={bucket.key}
            style={[styles.trendLabel, bucket.isFuture && styles.future]}
            accessible
            accessibilityLabel={
              bucket.isFuture
                ? `${bucket.fullLabel}, ${upcomingLabel(bucketNoun)}`
                : `${bucket.fullLabel}: ${bucket.completionRate}% completed${
                    bucket.isPartial ? ', still in progress' : ''
                  }`
            }>
            <Text
              style={[styles.trendLabelText, bucket.isActive && styles.labelActive]}
              numberOfLines={1}>
              {bucket.label}
            </Text>
            {bucket.subLabel ? (
              <Text style={styles.trendSub} numberOfLines={1}>
                {bucket.subLabel}
              </Text>
            ) : null}
            <Text style={styles.trendMark} numberOfLines={1}>
              {bucket.isFuture ? UPCOMING_MARK : `${bucket.completionRate}%`}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * A count and its share, "18 | 69%": one size, weight and colour, in columns
 * of fixed width, so the dividers sit one under another down a list.
 */
function CountShare({ count, percent }: { count: ReactNode; percent: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.countShare}>
      <Text style={[styles.countShareFigure, styles.countShareCount]}>{count}</Text>
      <View style={styles.countShareDivider} />
      <Text style={[styles.countShareFigure, styles.countSharePercent]}>{percent}%</Text>
    </View>
  );
}

// --- Status split ----------------------------------------------------------------

const DONUT = 108;
const DONUT_STROKE = 11;
const DONUT_RADIUS = (DONUT - DONUT_STROKE) / 2;

function ringPoint(fraction: number) {
  const angle = fraction * Math.PI * 2 - Math.PI / 2;
  return [DONUT / 2 + DONUT_RADIUS * Math.cos(angle), DONUT / 2 + DONUT_RADIUS * Math.sin(angle)];
}

function ringArc(from: number, to: number) {
  const [sx, sy] = ringPoint(from);
  const [ex, ey] = ringPoint(to);
  return `M ${sx} ${sy} A ${DONUT_RADIUS} ${DONUT_RADIUS} 0 ${to - from > 0.5 ? 1 : 0} 1 ${ex} ${ey}`;
}

export function StatusSplit({ segments, total }: { segments: StatusSegment[]; total: number }) {
  const tc = (color: string) => themeColor(palette, color);
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  const arcs = segments
    .filter((segment) => segment.count > 0)
    .reduce<{ status: number; color: string; from: number; to: number }[]>((laid, segment) => {
      const from = laid.at(-1)?.to ?? 0;
      return [
        ...laid,
        {
          status: segment.status,
          color: tc(segment.color),
          from,
          to: Math.min(1, from + segment.ratio),
        },
      ];
    }, []);

  return (
    <View style={styles.donutRow}>
      <Animated.View entering={FadeIn.delay(300).duration(500)} style={styles.donut}>
        <Svg width={DONUT} height={DONUT}>
          <Circle
            cx={DONUT / 2}
            cy={DONUT / 2}
            r={DONUT_RADIUS}
            fill="none"
            stroke={
              light
                ? 'rgba(71, 85, 105, 0.6)'
                : light
                  ? 'rgba(71, 85, 105, 0.6)'
                  : 'rgba(148, 163, 184, 0.38)'
            }
            strokeWidth={DONUT_STROKE}
          />
          {arcs.map(({ status, color, from, to }) =>
            to - from >= 0.9999 ? (
              <Circle
                key={status}
                cx={DONUT / 2}
                cy={DONUT / 2}
                r={DONUT_RADIUS}
                fill="none"
                stroke={color}
                strokeWidth={DONUT_STROKE}
              />
            ) : (
              <Path
                key={status}
                d={ringArc(from, to)}
                fill="none"
                stroke={color}
                strokeWidth={DONUT_STROKE}
              />
            )
          )}
        </Svg>
        <View style={styles.donutCenter} pointerEvents="none">
          <Text style={styles.donutTotal}>
            <CountUp value={total} />
          </Text>
          <Text style={styles.donutLabel}>Tasks</Text>
        </View>
      </Animated.View>
      <View style={styles.legend}>
        {segments.map((segment) => (
          <View key={segment.status} style={styles.legendItem}>
            <View style={[styles.swatch, { backgroundColor: tc(segment.color) }]} />
            <Text style={styles.legendLabel} numberOfLines={1}>
              {segment.label}
            </Text>
            <CountShare
              count={segment.count}
              percent={total > 0 ? Math.round((segment.count / total) * 100) : 0}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

// --- Breakdowns ------------------------------------------------------------------

/** Widths against the whole, so the two breakdown cards compare. */
export function BreakdownBars({ entries, total }: { entries: BreakdownEntry[]; total: number }) {
  const palette = useTheme();
  const tc = (color: string) => themeColor(palette, color);
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.breakdown}>
      {entries.map((entry, index) => {
        const percent = total > 0 ? Math.round((entry.count / total) * 100) : 0;
        return (
          <View key={String(entry.key)} style={styles.breakdownRow}>
            <View style={styles.breakdownLabel}>
              <View style={[styles.swatch, { backgroundColor: tc(entry.color) }]} />
              <Text style={styles.breakdownLabelText}>{entry.label}</Text>
            </View>
            <View style={styles.breakdownTrack}>
              <Animated.View
                entering={FadeIn.delay(300 + index * 60).duration(420)}
                style={[
                  styles.breakdownFill,
                  { width: `${percent}%`, backgroundColor: tc(entry.color) },
                ]}
              />
            </View>
            <CountShare
              count={<CountUp value={entry.count} />}
              percent={<CountUp value={percent} />}
            />
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (palette: Palette) => {
  const tc = (color: string) => themeColor(palette, color);
  const light = palette.name === 'light';
  return StyleSheet.create({
    faint: { color: tc(FAINT) },
    future: { opacity: 0.42 },
    labelActive: { color: palette.text },
    overflow: { overflow: 'visible' },
    swatch: { width: 9.6, height: 9.6, borderRadius: 3 },
    gridline: { height: 1, backgroundColor: tc(INSIGHTS_COLORS.gridLine) },

    bars: { gap: 10 },
    barsPlot: { flexDirection: 'row', gap: 9.6, minHeight: 168, paddingTop: 14 },
    axis: { justifyContent: 'space-between', alignItems: 'flex-end' },
    axisTick: {
      marginTop: -6,
      marginBottom: -6,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 12,
      fontVariant: ['tabular-nums'],
      color: tc(MUTED),
    },
    barsGrid: { flex: 1, minWidth: 0 },
    gridlines: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      flexDirection: 'column-reverse',
      justifyContent: 'space-between',
    },
    track: { flex: 1, flexDirection: 'row', alignItems: 'stretch', gap: 6.4 },
    column: { flex: 1, minWidth: 0 },
    stackArea: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: 2.4 },
    barCount: {
      height: 17.6,
      textAlign: 'center',
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 15,
      fontVariant: ['tabular-nums'],
      color: tc(MUTED),
    },
    stack: {
      flexDirection: 'column-reverse',
      overflow: 'hidden',
      borderTopLeftRadius: 6,
      borderTopRightRadius: 6,
    },
    stackActive: { boxShadow: '0 0 0 1.5px rgba(196, 181, 253, 0.6)' },
    segment: { flexBasis: 0, minHeight: 2 },
    pending: {
      height: 36,
      borderTopLeftRadius: 6,
      borderTopRightRadius: 6,
      borderWidth: 1,
      borderBottomWidth: 0,
      borderStyle: 'dashed',
      borderColor: light ? 'rgba(15, 23, 42, 0.17)' : 'rgba(255, 255, 255, 0.2)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.034)' : 'rgba(255, 255, 255, 0.04)',
    },
    barLabel: {
      height: BAR_LABEL_HEIGHT,
      paddingTop: 5.6,
      textAlign: 'center',
      fontFamily: fonts.semibold,
      fontSize: 12.5,
      color: tc(MUTED),
    },
    barsLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    legendInline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    legendInlineText: { fontFamily: fonts.regular, fontSize: 13, color: tc(MUTED) },

    trendPlot: { height: TREND_HEIGHT, marginLeft: TREND_GUTTER, marginTop: 6 },
    trendGrid: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      justifyContent: 'space-between',
    },
    trendTick: {
      position: 'absolute',
      right: '100%',
      marginRight: 7,
      top: -7,
      fontFamily: fonts.regular,
      fontSize: 11.8,
      lineHeight: 14,
      fontVariant: ['tabular-nums'],
      color: tc(MUTED),
    },
    divider: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      borderLeftWidth: 1,
      borderStyle: 'dashed',
      borderColor: light ? 'rgba(15, 23, 42, 0.17)' : 'rgba(255, 255, 255, 0.2)',
    },
    upcomingTag: {
      position: 'absolute',
      top: 2,
      fontFamily: fonts.semibold,
      fontSize: 10.5,
      letterSpacing: 0.4,
      color: tc(FAINT),
    },
    trendLabels: { flexDirection: 'row', marginTop: 8, marginLeft: TREND_GUTTER },
    trendLabel: { flex: 1, minWidth: 0, alignItems: 'center', gap: 1.6 },
    trendLabelText: { fontFamily: fonts.semibold, fontSize: 12, color: tc(MUTED) },
    trendSub: { fontFamily: fonts.regular, fontSize: 10.5, color: tc(FAINT) },
    trendMark: {
      fontFamily: fonts.medium,
      fontSize: 11,
      fontVariant: ['tabular-nums'],
      color: tc(FAINT),
    },

    donutRow: { alignItems: 'stretch', gap: 14 },
    donut: { alignSelf: 'center', width: DONUT, height: DONUT, marginTop: 4 },
    donutCenter: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
    },
    donutTotal: { fontFamily: fonts.bold, fontSize: 19, lineHeight: 22, color: palette.text },
    donutLabel: {
      fontFamily: fonts.semibold,
      fontSize: 10.5,
      letterSpacing: 0.5,
      textTransform: 'uppercase',
      color: tc(MUTED),
    },
    legend: { gap: 5 },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    legendLabel: { flex: 1, fontFamily: fonts.regular, fontSize: 13.5, color: tc(MUTED) },

    breakdown: { gap: 9.6 },
    breakdownRow: { flexDirection: 'row', alignItems: 'center', gap: 10.4 },
    breakdownLabel: { width: 84, flexDirection: 'row', alignItems: 'center', gap: 7.2 },
    breakdownLabelText: { fontFamily: fonts.regular, fontSize: 13.8, color: palette.text },
    breakdownTrack: {
      flex: 1,
      height: 8.8,
      borderRadius: 999,
      overflow: 'hidden',
      backgroundColor: tc(INSIGHTS_COLORS.gridLine),
    },
    breakdownFill: { height: '100%', borderRadius: 999 },

    // Fixed widths, so every bar ends on the same line and every divider sits
    // under the one above.
    countShare: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    countShareFigure: {
      fontFamily: fonts.bold,
      fontSize: 14,
      fontVariant: ['tabular-nums'],
      color: palette.text,
    },
    countShareCount: { width: 26, textAlign: 'right' },
    countSharePercent: { width: 40, textAlign: 'left' },
    countShareDivider: {
      width: 1,
      height: 13,
      backgroundColor: light ? 'rgba(15, 23, 42, 0.187)' : 'rgba(255, 255, 255, 0.22)',
    },
  });
};
