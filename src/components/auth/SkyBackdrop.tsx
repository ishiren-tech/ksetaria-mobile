import { BlurView } from 'expo-blur';
import { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { css } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { KsetralRift } from './KsetralRift';

/*
 * The gate behind the auth pages, at night: a black sky, a thin ring of
 * lavender light glowing like a halo, broken arcs turning slowly round it,
 * the Ksetral Rift inside, frosted panes of glass hanging either side, faint
 * lines down the edges, and small squares of light rising from the bottom.
 */

/** The ring's centre, as a share of the screen's height (AuthBackdrop dives from here). */
const CENTRE_Y = 0.4;

const SKY = '#000000';

/** The faintest violet light round the ring, so the black is not flat. */
const RING_GLOW = `radial-gradient(circle at 50% ${CENTRE_Y * 100}%, rgba(110, 90, 220, 0.12) 0%, rgba(110, 90, 220, 0.05) 30%, rgba(110, 90, 220, 0) 55%)`;

/** The lines down either edge: faint, fading out at both ends. */
const EDGE_LINE =
  'linear-gradient(180deg, rgba(210, 205, 255, 0) 0%, rgba(210, 205, 255, 0.1) 25%, rgba(210, 205, 255, 0.07) 70%, rgba(210, 205, 255, 0) 100%)';
const EDGE_LINE_XS = [0.04, 0.15, 0.85, 0.96];

/** The ring's white, and how it lights the black round it. */
const RING_LINE = '#ffffff';
/**
 * A steady white halo: a soft wide glow round the ring, faintly violet at its
 * edge, a tight bright one, and light spilling inward.
 */
const RING_HALO =
  '0 0 26px 6px rgba(200, 195, 255, 0.45), 0 0 8px 1px rgba(255, 255, 255, 0.85), inset 0 0 22px 4px rgba(215, 210, 255, 0.35)';
const ARC_LINE = 'rgba(200, 190, 255, 0.7)';
const ARC_STROKE = 1.5;

/** The panes' frost: milky glass, lighter at the top corner. */
const PANE =
  'linear-gradient(160deg, rgba(235, 230, 255, 0.24) 0%, rgba(215, 205, 255, 0.13) 50%, rgba(200, 190, 255, 0.08) 100%)';
const PANE_EDGE = 'rgba(225, 220, 255, 0.6)';

/** The squares of light: purple, blue and white, dimmed. Blue ones are only ever outlined. */
const SQUARE_PURPLE = 'rgba(170, 140, 255, 0.7)';
const SQUARE_BLUE = 'rgba(110, 150, 255, 0.7)';
const SQUARE_WHITE = 'rgba(255, 255, 255, 0.6)';
const SQUARE_COLOURS = [SQUARE_PURPLE, SQUARE_BLUE, SQUARE_WHITE];
/** How far up the squares rise before they are gone, as shares of the height: under 70% of the way. */
const SQUARE_RISE_MIN = 0.3;
const SQUARE_RISE_MAX = 0.66;

/**
 * The panes of glass: centre x and top as shares of the screen, width and
 * height as shares of its width and height, and a lean (skewY) toward the
 * middle, which stands in for the web's 3D turn.
 */
const PANES = [
  { x: 0.12, y: 0.1, w: 0.075, h: 0.062, skew: 10, delay: 0 },
  { x: 0.78, y: 0.08, w: 0.037, h: 0.034, skew: -8, delay: 1600 },
  { x: 0.9, y: 0.183, w: 0.039, h: 0.037, skew: -8, delay: 800 },
  { x: 0.142, y: 0.555, w: 0.05, h: 0.042, skew: 8, delay: 2400 },
  // Bottom right, below the ring and clear of the way in.
  { x: 0.87, y: 0.6, w: 0.06, h: 0.05, skew: -9, delay: 1200 },
  { x: 0.93, y: 0.71, w: 0.038, h: 0.034, skew: -9, delay: 2000 },
];

/** Squares of light rising at any one time. */
const SQUARE_COUNT = 64;
/** The broken arcs round the ring: how many, and the one gap left between each. */
const ARC_COUNT = 9;
const ARC_GAP = 0.022;

/** The ring's size, as a share of the screen's width (capped by its height). */
const RING_WIDTH = 0.82;
/** The radii of its parts, as shares of its outer radius (the broken arcs). */
const BRIGHT_RING = 0.92;
const INNER_RING = 0.875;
/** The rift's size, as a share of the ring's. */
const RIFT_SIZE = 0.72;

const spin = css.keyframes({
  from: { transform: [{ rotate: '0deg' }] },
  to: { transform: [{ rotate: '360deg' }] },
});

/** Same seed every mount, so the scatter does not reshuffle between visits. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

export function SkyBackdrop() {
  const { width, height } = useWindowDimensions();
  const centreY = height * CENTRE_Y;
  const ringSize = Math.min(width * RING_WIDTH, height * 0.42);
  const radius = ringSize / 2;

  // The broken arcs round the ring: arcs of uneven length, all with the same
  // gap between them, filling the circle exactly so there is no seam (seeded,
  // so they keep their shape between visits). The round caps reach into the
  // gaps, so each gap is drawn that much longer.
  const arcPattern = useMemo(() => {
    const next = seeded(4242);
    const circumference = 2 * Math.PI * (radius - 1);
    const gap = circumference * ARC_GAP;
    const weights = Array.from({ length: ARC_COUNT }, () => 0.15 + next() * next() * 1.6);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const arcLength = circumference - gap * ARC_COUNT;
    return weights
      .flatMap((weight) => [(weight / total) * arcLength - ARC_STROKE, gap + ARC_STROKE])
      .map((part) => part.toFixed(1))
      .join(' ');
  }, [radius]);

  const squares = useMemo(() => {
    const next = seeded(7);
    return Array.from({ length: SQUARE_COUNT }, () => {
      const rise = (SQUARE_RISE_MIN + next() * (SQUARE_RISE_MAX - SQUARE_RISE_MIN)) * height;
      const colour = SQUARE_COLOURS[Math.floor(next() * SQUARE_COLOURS.length)];
      return {
        // Anywhere across the width, starting just under the bottom edge.
        x: (0.03 + next() * 0.94) * width,
        y: height + 4,
        size: 3 + next() * 7,
        colour,
        // Some filled, some only outlined; the blue ones always outlined.
        filled: colour !== SQUARE_BLUE && next() < 0.55,
        duration: 12000 + next() * 8000,
        delay: next() * 12000,
        keyframes: css.keyframes({
          '0%': { opacity: 0, transform: [{ translateY: 0 }] },
          '15%': { opacity: 1 },
          '55%': { opacity: 0.7 },
          // Dissolved by the top of the rise, before 70% of the way up the screen.
          '100%': { opacity: 0, transform: [{ translateY: -rise }] },
        }),
      };
    });
  }, [width, height]);

  const panes = useMemo(
    () =>
      PANES.map((pane) => {
        const at = (lift: number) => ({
          transform: [{ translateY: lift }, { skewY: `${pane.skew}deg` }],
        });
        return {
          ...pane,
          width: pane.w * width,
          height: pane.h * height,
          keyframes: css.keyframes({
            '0%': at(0),
            '50%': at(-height * 0.02),
            '100%': at(0),
          }),
        };
      }),
    [width, height]
  );

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: SKY }]} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: RING_GLOW }]} />

      {/* Faint lines down either edge. */}
      {EDGE_LINE_XS.map((x) => (
        <View
          key={x}
          style={{
            position: 'absolute',
            left: x * width,
            top: 0,
            width: 1,
            height: height * 0.8,
            experimental_backgroundImage: EDGE_LINE,
          }}
        />
      ))}

      {/* The ring. */}
      <View
        style={{
          position: 'absolute',
          left: (width - ringSize) / 2,
          top: centreY - ringSize / 2,
          width: ringSize,
          height: ringSize,
        }}>
        {/* The broken arcs, turning slowly. */}
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            animationName: spin,
            animationDuration: '120s',
            animationIterationCount: 'infinite',
            animationTimingFunction: 'linear',
          }}>
          <Svg width={ringSize} height={ringSize}>
            <Circle
              cx={radius}
              cy={radius}
              r={radius - 1}
              stroke={ARC_LINE}
              strokeWidth={ARC_STROKE}
              strokeDasharray={arcPattern}
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        </Animated.View>
        {/* The bright ring, glowing steadily like a halo, and the dark band and thin line inside it. */}
        <View
          style={[
            styles.round,
            {
              position: 'absolute',
              inset: radius * (1 - BRIGHT_RING),
              borderWidth: 2,
              borderColor: RING_LINE,
              boxShadow: RING_HALO,
            },
          ]}
        />
        <View
          style={[
            styles.round,
            {
              position: 'absolute',
              inset: radius * (1 - BRIGHT_RING) + 2,
              borderWidth: radius * (BRIGHT_RING - INNER_RING) - 2,
              borderColor: 'rgba(255, 255, 255, 0.04)',
            },
          ]}
        />
        <View
          style={[
            styles.round,
            {
              position: 'absolute',
              inset: radius * (1 - INNER_RING),
              borderWidth: 1,
              borderColor: 'rgba(205, 195, 255, 0.45)',
            },
          ]}
        />
        {/* The Ksetral Rift, torn open in the heart of the gate. */}
        <KsetralRift
          style={{
            position: 'absolute',
            left: (ringSize * (1 - RIFT_SIZE)) / 2,
            top: (ringSize * (1 - RIFT_SIZE)) / 2,
            width: ringSize * RIFT_SIZE,
            height: ringSize * RIFT_SIZE,
          }}
        />
      </View>

      {/* Frosted panes of glass hanging either side, each on its own slow bob. */}
      {panes.map((pane) => (
        <Animated.View
          key={pane.x}
          style={{
            position: 'absolute',
            left: pane.x * width - pane.width / 2,
            top: pane.y * height,
            width: pane.width,
            height: pane.height,
            borderWidth: 1,
            borderColor: PANE_EDGE,
            borderRadius: 3,
            overflow: 'hidden',
            animationName: pane.keyframes,
            animationDuration: '9s',
            animationDelay: pane.delay,
            animationIterationCount: 'infinite',
            animationTimingFunction: 'ease-in-out',
          }}>
          <BlurView style={StyleSheet.absoluteFill} intensity={24} tint="light" />
          <View style={[StyleSheet.absoluteFill, { experimental_backgroundImage: PANE }]} />
        </Animated.View>
      ))}

      {/* Small squares of light, filled or outlined, rising from the bottom and fading as they go. */}
      {squares.map((square, index) => (
        <Animated.View
          key={index}
          style={{
            position: 'absolute',
            left: square.x,
            top: square.y,
            width: square.size,
            height: square.size,
            ...(square.filled
              ? { backgroundColor: square.colour }
              : { borderWidth: 1, borderColor: square.colour }),
            animationName: square.keyframes,
            animationDuration: square.duration,
            animationDelay: square.delay,
            animationIterationCount: 'infinite',
            animationTimingFunction: 'ease-out',
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  round: { borderRadius: 9999 },
});
