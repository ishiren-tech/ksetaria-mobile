import { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

/*
 * The familiar-introduction splash, after ksetaria-web's FamiliarSplashArt
 * (stacked layout, for phones): a twilight-violet sky with twinkling stars,
 * pixels in two corners and squares of light rising from the bottom, the
 * gate ring round the familiar, a glowing pedestal beneath it, and its name
 * written large with its rarity badge. The familiar itself is drawn by
 * whoever shows the splash, standing at `anchor`.
 */

export type SplashAnchor = {
  x: number;
  y: number;
  size: number;
  stageHeight: number;
  stageY: number;
};

const STAGE_SCALE = 1.05;
const STAGE_LIFT = 0.08;

/** Where the familiar stands on a phone: centred, a third of the way down. */
export function getSplashAnchor(width: number, height: number): SplashAnchor {
  const size = Math.min(height * 0.42, width * 0.78);
  const y = height * 0.34;
  return { x: width / 2, y, size, stageHeight: size * STAGE_SCALE, stageY: y - size * STAGE_LIFT };
}

/** A tiny seeded random, so the sky is dealt the same every time (the web's createRandom). */
function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STARS = (() => {
  const next = createRandom(1122);
  const between = (min: number, max: number) => min + next() * (max - min);
  return Array.from({ length: 70 }, () => {
    const bright = next() < 0.18;
    return {
      x: between(0, 100),
      y: between(0, 92),
      size: bright ? between(2.5, 4) : between(1, 2.4),
      delay: between(0, 4),
      duration: between(2.2, 4.6),
    };
  });
})();

const EMBERS = (() => {
  const next = createRandom(20261122);
  const between = (min: number, max: number) => min + next() * (max - min);
  const layers = [
    { count: 26, size: [7, 16], rise: [22, 62], duration: [6, 11] },
    { count: 44, size: [5, 11], rise: [4, 14], duration: [2.5, 5] },
  ];
  return layers.flatMap((layer) =>
    Array.from({ length: layer.count }, () => {
      const duration = between(layer.duration[0], layer.duration[1]);
      const outline = next() < 0.45;
      const size = Math.round(between(layer.size[0], layer.size[1]));
      return {
        x: between(0, 100),
        size: outline ? Math.max(size, 6) : size,
        rise: between(layer.rise[0], layer.rise[1]),
        drift: between(-1.2, 1.2),
        alpha: between(0.5, 0.95),
        outline,
        duration,
        delay: next() * duration,
      };
    })
  );
})();

const PIXEL_GRID = 10;
const PIXELS = (() => {
  const next = createRandom(707);
  const squares: {
    column: number;
    row: number;
    opacity: number;
    delay: number;
    duration: number;
  }[] = [];
  for (let row = 0; row < PIXEL_GRID; row += 1) {
    for (let column = 0; column < PIXEL_GRID - row; column += 1) {
      const nearness = 1 - (column + row) / (PIXEL_GRID - 1);
      squares.push({
        column,
        row,
        opacity: 0.14 + 0.62 * nearness ** 1.2,
        delay: next() * 4,
        duration: 2 + next() * 2.5,
      });
    }
  }
  return squares;
})();

const RARITY_TONES = {
  SR: { from: '#5b21b6', to: '#a78bfa', edge: 'rgba(237, 233, 254, 0.95)' },
  SSR: { from: '#b45309', to: '#fcd34d', edge: 'rgba(254, 243, 199, 0.95)' },
  UR: { from: '#0e7490', to: '#f0abfc', edge: 'rgba(236, 254, 255, 0.95)' },
} as const;

const SPARK_PATH =
  'M20 0 C21.5 13 27 18.5 40 20 C27 21.5 21.5 27 20 40 C18.5 27 13 21.5 0 20 C13 18.5 18.5 13 20 0 Z';

const SERIF = Platform.select({ ios: 'Georgia', default: 'serif' });

const twinkle = css.keyframes({
  '0%': { opacity: 0.25, transform: [{ scale: 0.7 }] },
  '50%': { opacity: 1, transform: [{ scale: 1.2 }] },
  '100%': { opacity: 0.25, transform: [{ scale: 0.7 }] },
});

const pixelPulse = (alpha: number) =>
  css.keyframes({
    '0%': { opacity: alpha * 0.3 },
    '50%': { opacity: alpha },
    '100%': { opacity: alpha * 0.3 },
  });

const PIXEL_PULSES = PIXELS.map((pixel) => pixelPulse(pixel.opacity));

export function FamiliarSplashArt({
  name,
  rarityLabel,
  anchor,
  width,
  height,
  shown,
  fadeMs,
}: {
  name: string;
  rarityLabel?: string;
  anchor: SplashAnchor;
  width: number;
  height: number;
  shown: boolean;
  fadeMs: number;
}) {
  const reduceMotion = useReducedMotion();
  const s = anchor.size;
  const label = String(rarityLabel ?? '').toUpperCase();
  const tone = RARITY_TONES[label as keyof typeof RARITY_TONES] ?? RARITY_TONES.SR;
  const pixel = Math.min(18, Math.max(10, width * 0.0125));

  const embers = useMemo(
    () =>
      EMBERS.map((ember) =>
        css.keyframes({
          '0%': { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
          '15%': { opacity: ember.alpha },
          '60%': { opacity: ember.alpha * 0.7 },
          '100%': {
            opacity: 0,
            transform: [
              { translateX: (ember.drift / 100) * width },
              { translateY: -(ember.rise / 100) * height },
              { scale: 0.6 },
            ],
          },
        })
      ),
    [width, height]
  );

  const loop = (name: ReturnType<typeof css.keyframes>, duration: number, delay: number) =>
    reduceMotion
      ? null
      : {
          animationName: name,
          animationDuration: `${duration}s`,
          animationDelay: `-${delay}s`,
          animationIterationCount: 'infinite' as const,
          animationTimingFunction: 'ease-in-out' as const,
        };

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { opacity: shown ? 1 : 0, transitionProperty: 'opacity', transitionDuration: fadeMs },
      ]}>
      {/* The sky. */}
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            experimental_backgroundImage: `radial-gradient(ellipse at ${anchor.x}px ${anchor.y}px, rgba(147, 155, 255, 0.35) 0%, transparent 70%), radial-gradient(ellipse at 100% 100%, rgba(196, 160, 255, 0.55) 0%, transparent 65%), radial-gradient(ellipse at 0% 100%, rgba(170, 140, 255, 0.4) 0%, transparent 60%), linear-gradient(165deg, #2c2f73 0%, #3c3d92 32%, #5852c2 64%, #8a7ae6 100%)`,
          },
        ]}
      />
      {(['top-left', 'bottom-right'] as const).map((corner) => (
        <View
          key={corner}
          style={[
            styles.pixels,
            corner === 'top-left'
              ? { left: 20, top: 56 }
              : { right: 20, bottom: 20, transform: [{ rotate: '180deg' }] },
          ]}>
          {PIXELS.map((square, index) => (
            <Animated.View
              key={`${square.column}-${square.row}`}
              style={[
                styles.pixel,
                {
                  left: square.column * (pixel + 3),
                  top: square.row * (pixel + 3),
                  width: pixel,
                  height: pixel,
                  opacity: square.opacity,
                },
                loop(PIXEL_PULSES[index], square.duration, square.delay),
              ]}
            />
          ))}
        </View>
      ))}
      {EMBERS.map((ember, index) => (
        <Animated.View
          key={index}
          style={[
            styles.ember,
            ember.outline && styles.emberOutline,
            {
              left: `${ember.x}%`,
              width: ember.size,
              height: ember.size,
            },
            reduceMotion
              ? { opacity: ember.alpha * 0.5 }
              : {
                  animationName: embers[index],
                  animationDuration: `${ember.duration}s`,
                  animationDelay: `-${ember.delay}s`,
                  animationIterationCount: 'infinite',
                  animationTimingFunction: 'linear',
                },
          ]}
        />
      ))}
      {STARS.map((star, index) => (
        <Animated.View
          key={index}
          style={[
            styles.star,
            {
              left: `${star.x}%`,
              top: `${star.y}%`,
              width: star.size,
              height: star.size,
              borderRadius: star.size / 2,
            },
            loop(twinkle, star.duration, star.delay),
          ]}
        />
      ))}

      {/* The gate ring behind the familiar, the beam and the pedestal under it. */}
      <View
        style={{
          position: 'absolute',
          left: anchor.x - s * 0.75,
          top: anchor.y - s * 0.04 - s * 0.75,
          width: s * 1.5,
          height: s * 1.5,
          opacity: 0.9,
        }}>
        <Svg width="100%" height="100%" viewBox="0 0 1000 1000">
          <Circle
            cx={500}
            cy={500}
            r={430}
            fill="none"
            stroke="rgba(221, 214, 254, 0.25)"
            strokeWidth={34}
          />
          <Circle
            cx={500}
            cy={500}
            r={410}
            fill="none"
            stroke="rgba(255, 255, 255, 0.9)"
            strokeWidth={9}
          />
          <Circle
            cx={500}
            cy={500}
            r={385}
            fill="none"
            stroke="rgba(196, 181, 253, 0.55)"
            strokeWidth={3}
          />
          <Circle
            cx={500}
            cy={500}
            r={472}
            fill="none"
            stroke="rgba(255, 255, 255, 0.6)"
            strokeWidth={4}
            strokeDasharray="22 18"
          />
        </Svg>
      </View>
      <View
        style={{
          position: 'absolute',
          left: anchor.x - s * 0.17,
          top: anchor.y + s * 0.5 - s * 0.34,
          width: s * 0.34,
          height: s * 0.34,
          experimental_backgroundImage:
            'radial-gradient(ellipse closest-side at 50% 100%, rgba(224, 242, 254, 0.55) 0%, rgba(196, 181, 253, 0.12) 60%, transparent 100%)',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: anchor.x - s * 0.65 * 0.46,
          top: anchor.y + s * 0.5 - s * 0.2 * 0.38 * 0.5,
          width: s * 1.3 * 0.46,
          height: s * 0.2 * 0.38,
          borderRadius: 999,
          experimental_backgroundImage:
            'radial-gradient(ellipse, rgba(186, 230, 253, 0.95) 0%, rgba(165, 180, 252, 0.35) 60%, transparent 72%)',
        }}
      />

      {/* The name, with its orbit, star and rarity. */}
      <Animated.View
        style={[
          styles.nameplate,
          {
            top: anchor.y + s * 0.68,
            gap: s * 0.04,
            opacity: shown ? 1 : 0,
            transform: [{ translateX: shown || reduceMotion ? 0 : 32 }],
            transitionProperty: ['opacity', 'transform'],
            transitionDuration: [800, 1000],
            transitionDelay: 600,
          },
        ]}>
        <Svg
          width={s * 0.12}
          height={s * 0.12}
          viewBox="0 0 40 40"
          style={{ marginBottom: -s * 0.04 }}>
          <Path d={SPARK_PATH} fill="#ffffff" />
        </Svg>
        <View style={styles.nameRing}>
          <Svg
            style={{
              position: 'absolute',
              left: '-9%',
              top: '-28%',
              width: '118%',
              height: '165%',
            }}
            viewBox="0 0 400 140"
            preserveAspectRatio="none">
            <Defs>
              <LinearGradient
                id="orbitA"
                x1="148"
                y1="12"
                x2="370"
                y2="95"
                gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#fff" stopOpacity="0" />
                <Stop offset="0.35" stopColor="#fff" stopOpacity="0.95" />
                <Stop offset="0.65" stopColor="#fff" stopOpacity="0.95" />
                <Stop offset="1" stopColor="#fff" stopOpacity="0" />
              </LinearGradient>
              <LinearGradient
                id="orbitB"
                x1="252"
                y1="128"
                x2="30"
                y2="45"
                gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor="#fff" stopOpacity="0" />
                <Stop offset="0.35" stopColor="#fff" stopOpacity="0.95" />
                <Stop offset="0.65" stopColor="#fff" stopOpacity="0.95" />
                <Stop offset="1" stopColor="#fff" stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Path
              d="M 151.34 12.04 A 188 60 0 0 1 370.39 95.36"
              stroke="url(#orbitA)"
              strokeWidth={2}
              fill="none"
              strokeLinecap="round"
              transform="rotate(-14 200 70)"
            />
            <Path
              d="M 248.66 127.96 A 188 60 0 0 1 29.61 44.64"
              stroke="url(#orbitB)"
              strokeWidth={2}
              fill="none"
              strokeLinecap="round"
              transform="rotate(-14 200 70)"
            />
          </Svg>
          {/* The web sets the name in Cormorant, far narrower than any phone
              serif, so it is sized to fit the plate on one line. */}
          <Text
            style={[styles.name, { fontSize: Math.min(152, s * 0.33, (width * 0.84) / 4.4) }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            accessibilityRole="header">
            {name}
          </Text>
        </View>
        <Animated.View
          style={[
            styles.rarity,
            {
              gap: s * 0.012,
              opacity: shown ? 1 : 0,
              transform: [{ scale: shown || reduceMotion ? 1 : 0.6 }],
              transitionProperty: ['opacity', 'transform'],
              transitionDuration: [500, 700],
              transitionDelay: 1100,
            },
          ]}
          accessibilityLabel={`Rarity ${label || 'SR'}`}>
          <View
            style={{
              width: s * 0.26,
              height: 1.5,
              experimental_backgroundImage: `linear-gradient(90deg, transparent, ${tone.edge})`,
            }}
          />
          <Svg width={s * 0.055} height={s * 0.055} viewBox="0 0 40 40">
            <Path d={SPARK_PATH} fill="none" stroke={tone.edge} strokeWidth={2.6} />
          </Svg>
          <View
            style={[
              styles.gem,
              { width: s * 0.3, height: s * 0.3, boxShadow: `0 0 18px ${tone.to}` },
            ]}>
            <Svg style={StyleSheet.absoluteFill} viewBox="0 0 40 40">
              <Defs>
                <LinearGradient id="gemFill" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor={tone.to} />
                  <Stop offset="1" stopColor={tone.from} />
                </LinearGradient>
              </Defs>
              <Path d={SPARK_PATH} fill="url(#gemFill)" />
            </Svg>
            <Text style={[styles.gemLabel, { fontSize: s * 0.09 }]}>{label || 'SR'}</Text>
          </View>
          <Svg width={s * 0.055} height={s * 0.055} viewBox="0 0 40 40">
            <Path d={SPARK_PATH} fill="none" stroke={tone.edge} strokeWidth={2.6} />
          </Svg>
          <View
            style={{
              width: s * 0.26,
              height: 1.5,
              experimental_backgroundImage: `linear-gradient(90deg, ${tone.edge}, transparent)`,
            }}
          />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pixels: { position: 'absolute', width: 210, height: 210 },
  pixel: {
    position: 'absolute',
    borderRadius: 2,
    backgroundColor: 'rgba(237, 233, 254, 0.95)',
    boxShadow: '0 0 6px rgba(221, 214, 254, 0.35)',
  },
  ember: {
    position: 'absolute',
    bottom: 0,
    opacity: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    boxShadow: '0 0 6px rgba(255, 255, 255, 0.85)',
  },
  emberOutline: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
  },
  star: {
    position: 'absolute',
    backgroundColor: '#ffffff',
    boxShadow: '0 0 6px 1px rgba(255, 255, 255, 0.75)',
  },
  nameplate: { position: 'absolute', left: '6%', right: '6%', alignItems: 'center' },
  // Padded, so its glow isn't clipped at the edges of the text.
  name: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    fontFamily: SERIF,
    fontStyle: 'italic',
    fontWeight: '700',
    lineHeight: undefined,
    letterSpacing: 0.5,
    textAlign: 'center',
    color: '#ffffff',
    textShadowColor: 'rgba(221, 214, 254, 0.9)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 18,
  },
  nameRing: { alignSelf: 'center', maxWidth: '100%' },
  rarity: { flexDirection: 'row', alignItems: 'center' },
  gem: { alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  gemLabel: {
    fontFamily: SERIF,
    fontStyle: 'italic',
    fontWeight: '700',
    color: '#ffffff',
    textShadowColor: 'rgba(30, 27, 75, 0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
});
