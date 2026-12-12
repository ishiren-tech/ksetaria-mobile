import { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';

import { useUserSettings } from '@/lib/queries';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import type { Palette } from '@/theme';

/*
 * The page background, after ksetaria-web's DefaultBackground
 * (styles/default-background.css "Aurora drift"): two layers of soft aurora
 * ribbons drifting against each other across the ground, the whole glow
 * masked to the top-right corner and slowly breathing. Dark: deep ribbons on
 * #18181b, the far layer difference-blended. Light (Blanc's
 * refinements/background.css): paler ribbons on #f8fafc under a light veil,
 * the far layer multiplied so it darkens the near one rather than inverting it.
 *
 * React Native has no repeating gradients, CSS masks or element blur, so:
 * - each layer is a square strip whose one gradient spells out every repeat,
 *   turned to the web's 132° axis, and slid exactly one period along that
 *   axis per loop, so the pattern lands back on itself;
 * - the corner mask is a radial overlay in the ground colour, which over an
 *   opaque ground is the same thing.
 */

/** The web's 132deg gradient axis, as a turn of a top-to-bottom gradient. */
const AXIS_TURN = '-48deg';

/** clamp(min, vw * share, max), as the web sizes each layer's period. */
const clampPeriod = (width: number, min: number, share: number, max: number) =>
  Math.min(max, Math.max(min, width * share));

/**
 * One layer's gradients, every repeat written out: the dark veil that parts
 * the ribbons, over the ribbon colours themselves.
 */
function buildLayerImage(length: number, period: number, reversed: boolean, palette: Palette) {
  const at = (px: number) => `${((px / length) * 100).toFixed(3)}%`;
  const ribbons = reversed ? [...palette.aurora].reverse() : palette.aurora;
  const veil = palette.auroraVeil;
  const clear = hexToClear(veil);
  const count = Math.ceil(length / period) + 1;

  const colourStops: string[] = [];
  for (let k = 0; k < count; k += 1) {
    ribbons.forEach((colour, index) => {
      colourStops.push(`${colour} ${at(k * period + (index / 4) * period)}`);
    });
  }

  // The veil repeats every half period: dark, easing to clear and back.
  const veilPeriod = period * 0.5;
  const veilStops: string[] = [];
  for (let k = 0; k < count * 2; k += 1) {
    const base = k * veilPeriod;
    veilStops.push(
      `${veil} ${at(base)}`,
      `${veil} ${at(base + period * 0.219)}`,
      `${clear} ${at(base + period * 0.3125)}`,
      `${clear} ${at(base + period * 0.375)}`
    );
  }

  return `linear-gradient(180deg, ${veilStops.join(', ')}), linear-gradient(180deg, ${colourStops.join(', ')})`;
}

/** A #rrggbb colour at no opacity, so a gradient fades to it without greying. */
function hexToClear(hex: string) {
  const value = parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, 0)`;
}

function AuroraLayer({
  size,
  period,
  direction,
  durationSeconds,
  reversed,
  blended,
  animate,
}: {
  size: number;
  period: number;
  direction: 1 | -1;
  durationSeconds: number;
  reversed: boolean;
  /** The far layer: blended into the near one (difference dark, multiply light). */
  blended: boolean;
  animate: boolean;
}) {
  const { width, height } = useWindowDimensions();
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const image = useMemo(
    () => buildLayerImage(size, period, reversed, palette),
    [size, period, reversed, palette]
  );
  const drift = useMemo(
    () =>
      css.keyframes({
        from: { transform: [{ rotate: AXIS_TURN }, { translateY: 0 }] },
        to: { transform: [{ rotate: AXIS_TURN }, { translateY: direction * period }] },
      }),
    [direction, period]
  );

  return (
    <Animated.View
      style={[
        styles.layer,
        {
          width: size,
          height: size,
          left: (width - size) / 2,
          top: (height - size) / 2,
          experimental_backgroundImage: image,
          mixBlendMode: !blended ? 'normal' : palette.name === 'light' ? 'multiply' : 'difference',
          transform: [{ rotate: AXIS_TURN }, { translateY: 0 }],
        },
        animate && {
          animationName: drift,
          animationDuration: `${durationSeconds}s`,
          animationIterationCount: 'infinite',
          animationTimingFunction: 'linear',
        },
      ]}
    />
  );
}

/** The ribbons' direction on screen, up and to the right: the 132° axis turned a quarter. */
const RIBBON_ANGLE = (48 * Math.PI) / 180;
const ALONG = { x: Math.cos(RIBBON_ANGLE), y: -Math.sin(RIBBON_ANGLE) };
const ACROSS = { x: Math.sin(RIBBON_ANGLE), y: Math.cos(RIBBON_ANGLE) };

/**
 * Where the dark theme's ribbons end, so they are not all one length: each
 * cut lies along the ribbons, `offset` across from the top-right corner's
 * line (negative: up and left of it), and lets a ribbon show for `reach`
 * once it is on screen (pt, on a 402pt-wide screen). The ribbons drift
 * across the cuts, so which ribbon is long or short keeps changing.
 */
const CUTS = [
  { offset: -260, reach: 120 },
  { offset: -150, reach: 300 },
  { offset: -40, reach: 190 },
  { offset: 70, reach: 380 },
  { offset: 180, reach: 160 },
  { offset: 290, reach: 330 },
  { offset: 400, reach: 210 },
  { offset: 520, reach: 280 },
];
/** A cut's width across the ribbons, at 402pt wide. */
const CUT_WIDTH = 130;
/** How far past its end a cut's fade begins and is gone: shares of its half-length. */
const CUT_SOLID = 0.55;
const CUT_END = 0.78;

/**
 * Soft bars of the ground colour lying along the ribbons, from past each
 * ribbon's end off to the bottom-left, so some ribbons stop short of others.
 */
function AuroraCuts() {
  const { width, height } = useWindowDimensions();
  const palette = useTheme();
  const cuts = useMemo(() => {
    const scale = width / 402;
    const half = Math.hypot(width, height);
    const thickness = CUT_WIDTH * scale;
    const image = `radial-gradient(ellipse farthest-side at 50% 50%, ${palette.background} 0%, ${palette.background} ${CUT_SOLID * 100}%, ${hexToClear(palette.background)} 100%)`;
    return CUTS.map(({ offset, reach }) => {
      const d = offset * scale;
      // The line's point beside the top-right corner, then down-left along it
      // to where it comes on screen (over the right edge or the top), then on
      // by the reach: there the ribbon fades out.
      const baseX = width + ACROSS.x * d;
      const baseY = ACROSS.y * d;
      const onScreen = d >= 0 ? (baseX - width) / ALONG.x : -baseY / -ALONG.y;
      const along = Math.max(0, onScreen) + reach * scale;
      const endX = baseX - ALONG.x * along;
      const endY = baseY - ALONG.y * along;
      // The bar's middle sits back along the line, so its fade lands on the end.
      const midX = endX - ALONG.x * CUT_END * half;
      const midY = endY - ALONG.y * CUT_END * half;
      return {
        key: offset,
        style: {
          position: 'absolute' as const,
          left: midX - half,
          top: midY - thickness / 2,
          width: half * 2,
          height: thickness,
          experimental_backgroundImage: image,
          transform: [{ rotate: `-${(RIBBON_ANGLE * 180) / Math.PI}deg` }],
        },
      };
    });
  }, [width, height, palette.background]);
  return (
    <>
      {cuts.map((cut) => (
        <View key={cut.key} style={cut.style} />
      ))}
    </>
  );
}

export function AuroraBackground() {
  const { width, height } = useWindowDimensions();
  const settings = useUserSettings();
  // Settings > Appearance > Disable background animation holds it still.
  const animate = !useReducedMotion() && !settings.data?.disableBgAnimation;
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const [opacityLow, opacityHigh] = palette.auroraOpacity;
  const breathe = useMemo(
    () => css.keyframes({ from: { opacity: opacityLow }, to: { opacity: opacityHigh } }),
    [opacityLow, opacityHigh]
  );

  const nearPeriod = clampPeriod(width, 300, 0.32, 560);
  const farPeriod = clampPeriod(width, 430, 0.46, 800);
  // Big enough that a full period of travel never drags an edge into view.
  const diagonal = Math.hypot(width, height);
  const nearSize = Math.ceil(diagonal + nearPeriod * 2);
  const farSize = Math.ceil(diagonal + farPeriod * 2);

  return (
    <View style={[StyleSheet.absoluteFill, styles.ground]} pointerEvents="none">
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.glow,
          animate && {
            animationName: breathe,
            animationDuration: '19s',
            animationIterationCount: 'infinite',
            animationDirection: 'alternate',
            animationTimingFunction: 'ease-in-out',
          },
        ]}>
        {/* Near ribbons drift down-right; far ribbons, wider and softer,
            counter-drift on the same axis and are difference-blended. */}
        <AuroraLayer
          size={nearSize}
          period={nearPeriod}
          direction={1}
          durationSeconds={46}
          reversed={false}
          blended={false}
          animate={animate}
        />
        <AuroraLayer
          size={farSize}
          period={farPeriod}
          direction={-1}
          durationSeconds={71}
          reversed
          blended
          animate={animate}
        />
      </Animated.View>
      {/* The web masks the glow to the top-right corner. */}
      <View style={[StyleSheet.absoluteFill, styles.cornerMask]} />
      {palette.name === 'dark' ? <AuroraCuts /> : null}
    </View>
  );
}

const makeStyles = (palette: Palette) =>
  StyleSheet.create({
    ground: { backgroundColor: palette.background, overflow: 'hidden' },
    glow: { opacity: palette.auroraOpacity[0], isolation: 'isolate', overflow: 'hidden' },
    layer: { position: 'absolute' },
    // Clear at the corner, the ground beyond. Dark lets the ribbons run
    // further, toward the left edge (the top-left corner is 71% of the way
    // out), and AuroraCuts ends them at uneven lengths; light keeps the
    // web's tighter corner.
    cornerMask: {
      experimental_backgroundImage:
        palette.name === 'dark'
          ? `radial-gradient(ellipse at 100% 0%, ${hexToClear(palette.background)} 16%, ${palette.background} 100%)`
          : `radial-gradient(ellipse at 100% 0%, ${hexToClear(palette.background)} 10%, ${palette.background} 70%)`,
    },
  });
