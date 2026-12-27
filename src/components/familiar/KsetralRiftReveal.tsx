import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { css, cubicBezier, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Path, RadialGradient, Stop } from 'react-native-svg';

import { Pressable } from '@/components/Pressable';
import { KsetralRiftScene } from '@/components/home/KsetralRiftScene';
import { Icon } from '@/components/ui';
import { QURINOA_EXPRESSION } from '@/lib/familiars/qurinoa';
import { fonts } from '@/theme';

import { FamiliarSplashArt, getSplashAnchor } from './FamiliarSplashArt';
import { FamiliarStage } from './FamiliarStage';

/*
 * The first familiar stepping out of the Ksetral Rift, over the whole screen,
 * after ksetaria-web's KsetralRiftReveal. The rift lifts from the familiar's
 * spot to the middle of the screen while the page dims, churns and beats, and
 * throws out rays until the screen turns white. In the white the familiar's
 * quote, if it has one, fades in a word at a time and away. Then, as the white
 * fades, the familiar appears on its splash art and its arrival is written
 * out beneath. A tap anywhere sends it gliding to its spot, and `onDone` is
 * called once it is there.
 */

export type Rect = { x: number; y: number; width: number; height: number };

type Phase = 'rising' | 'surging' | 'rays' | 'whiteout' | 'emerging' | 'joined' | 'returning';

const TIMING = {
  moveMs: 1000,
  raysAtMs: 2200,
  whiteoutAtMs: 3400,
  whiteoutMs: 800,
  emergeAtMs: 4700,
  emergeMs: 2200,
  joinedAtMs: 6600,
  typeMsPerCharacter: 40,
  returnMs: 1000,
  quotePauseMs: 400,
  quoteWordMs: 260,
  quoteFadeMs: 800,
  quoteHoldMs: 2000,
  quoteOutMs: 700,
};
const REDUCED_MOTION_PACE = 0.35;
const STIRRING_FRENZY = 0.22;
const REVEAL_FRENZY = 1;

const RAY_LAYERS = [
  { count: 14, width: [0.4, 9], brightness: [0.65, 1], reach: 60, spinS: 22, reverse: false },
  { count: 20, width: [0.3, 6.5], brightness: [0.45, 0.9], reach: 44, spinS: 30, reverse: true },
  { count: 28, width: [0.25, 4], brightness: [0.35, 0.8], reach: 30, spinS: 16, reverse: false },
] as const;

const RAY_COLORS: Record<string, string[]> = {
  SR: ['233, 213, 255', '216, 180, 254', '196, 160, 255', '167, 139, 250'],
  SSR: ['254, 243, 199', '253, 224, 140', '252, 211, 77', '251, 191, 36'],
  UR: ['236, 254, 255', '165, 243, 252', '103, 232, 249', '240, 171, 252'],
};

const SERIF = Platform.select({ ios: 'Georgia', default: 'serif' });

function quoteMsFor(words: number) {
  if (!words) return 0;
  return (
    TIMING.quotePauseMs +
    (words - 1) * TIMING.quoteWordMs +
    TIMING.quoteFadeMs +
    TIMING.quoteHoldMs +
    TIMING.quoteOutMs
  );
}

/** Each layer's beams, spread a little unevenly round the circle, dealt once per reveal. */
function buildRayLayers(rarityLabel?: string) {
  const colors = RAY_COLORS[String(rarityLabel ?? '').toUpperCase()] ?? RAY_COLORS.SR;
  const between = ([low, high]: readonly [number, number]) => low + (high - low) * Math.random();
  return RAY_LAYERS.map((layer) => {
    const spacing = 360 / layer.count;
    const beams = Array.from({ length: layer.count }, (_, index) => {
      const center = spacing * (index + 0.5) + (Math.random() - 0.5) * spacing * 0.7;
      const thickness = layer.width[0] + (layer.width[1] - layer.width[0]) * Math.random() ** 2;
      return {
        center,
        half: Math.min(thickness, spacing * 0.9) / 2,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: between(layer.brightness),
      };
    });
    return { ...layer, beams, from: Math.random() * 360 };
  });
}

const spinForward = css.keyframes({
  from: { transform: [{ rotate: '0deg' }] },
  to: { transform: [{ rotate: '360deg' }] },
});
const spinBack = css.keyframes({
  from: { transform: [{ rotate: '0deg' }] },
  to: { transform: [{ rotate: '-360deg' }] },
});
const shake = (amount: number) =>
  css.keyframes({
    '0%': { transform: [{ translateX: 0 }, { translateY: 0 }] },
    '25%': { transform: [{ translateX: -amount }, { translateY: amount * 0.6 }] },
    '50%': { transform: [{ translateX: amount * 0.8 }, { translateY: -amount * 0.7 }] },
    '75%': { transform: [{ translateX: -amount * 0.5 }, { translateY: -amount * 0.4 }] },
    '100%': { transform: [{ translateX: 0 }, { translateY: 0 }] },
  });
const SHAKE_SOFT = shake(3);
const SHAKE_HARD = shake(6);

/** A wedge from the centre between two angles (degrees clockwise from the top). */
function wedge(cx: number, cy: number, radius: number, from: number, to: number) {
  const point = (degrees: number) => {
    const radians = (degrees * Math.PI) / 180;
    return `${(cx + radius * Math.sin(radians)).toFixed(2)} ${(cy - radius * Math.cos(radians)).toFixed(2)}`;
  };
  return `M${cx} ${cy} L${point(from)} A${radius} ${radius} 0 0 1 ${point(to)} Z`;
}

export function KsetralRiftReveal({
  fromRect,
  getHomeRect,
  familiarName,
  rarityLabel,
  quote,
  onDone,
}: {
  fromRect: Rect;
  getHomeRect: () => Promise<Rect | null>;
  familiarName: string;
  rarityLabel?: string;
  quote?: string;
  onDone: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const pace = reduceMotion ? REDUCED_MOTION_PACE : 1;
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  // The stage: the familiar's spot scaled up, as large as fits in half the
  // screen. It moves by transform alone, from the spot and back.
  const [stage] = useState(() => {
    const aspect = fromRect.width / Math.max(fromRect.height, 1);
    let stageHeight = height * 0.5;
    let stageWidth = stageHeight * aspect;
    if (stageWidth > width * 0.5) {
      stageWidth = width * 0.5;
      stageHeight = stageWidth / aspect;
    }
    return {
      x: (width - stageWidth) / 2,
      y: (height - stageHeight) / 2,
      width: stageWidth,
      height: stageHeight,
    };
  });
  const [target, setTarget] = useState<Rect>(fromRect);
  const [lifted, setLifted] = useState(false);
  const [phase, setPhase] = useState<Phase>('rising');
  const [frenzy, setFrenzy] = useState(STIRRING_FRENZY);
  const [rayLayers] = useState(() => buildRayLayers(rarityLabel));
  const [anchor] = useState(() => getSplashAnchor(width, height));
  const [words] = useState(() =>
    String(quote ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
  );
  const [quoteState, setQuoteState] = useState<'hidden' | 'shown' | 'leaving'>('hidden');
  const quoteMs = quoteMsFor(words.length);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  const message = `${familiarName}, your very first Familiar, has joined your adventure!`;
  const [typed, setTyped] = useState(0);
  const typing = phase === 'joined' || phase === 'returning';
  useEffect(() => {
    if (!typing || typed >= message.length) return;
    const timer = setTimeout(
      () => setTyped(reduceMotion ? message.length : typed + 1),
      reduceMotion ? 0 : TIMING.typeMsPerCharacter
    );
    return () => clearTimeout(timer);
  }, [typing, typed, message.length, reduceMotion]);

  // The way out, from the tap to the familiar standing on its splash.
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, action: () => void) => timers.push(setTimeout(action, ms * pace));
    const center = { x: stage.x, y: stage.y, width: stage.width, height: stage.height };

    // A moment on, so the stage is drawn where the rift was before it moves.
    timers.push(
      setTimeout(() => {
        setTarget(center);
        setLifted(true);
      }, 40)
    );
    at(TIMING.moveMs, () => setPhase('surging'));
    at(TIMING.raysAtMs, () => setPhase('rays'));
    at(TIMING.whiteoutAtMs, () => setPhase('whiteout'));
    // Once the screen is white, the familiar is set down where the splash stands it.
    const whiteAtMs = TIMING.whiteoutAtMs + TIMING.whiteoutMs;
    at(whiteAtMs, () => {
      const scale = anchor.stageHeight / stage.height;
      setTarget({
        x: anchor.x - (stage.width * scale) / 2,
        y: anchor.stageY - (stage.height * scale) / 2,
        width: stage.width * scale,
        height: stage.height * scale,
      });
    });
    if (quoteMs) {
      at(whiteAtMs + TIMING.quotePauseMs, () => setQuoteState('shown'));
      at(whiteAtMs + quoteMs - TIMING.quoteOutMs, () => setQuoteState('leaving'));
    }
    at(TIMING.emergeAtMs + quoteMs, () => setPhase('emerging'));
    at(TIMING.joinedAtMs + quoteMs, () => setPhase('joined'));

    // The churn builds from the tap until the screen is white.
    const startedAt = Date.now();
    const ramp = setInterval(() => {
      const progress = Math.min(1, (Date.now() - startedAt) / (TIMING.whiteoutAtMs * pace));
      setFrenzy(
        reduceMotion ? 0 : STIRRING_FRENZY + (REVEAL_FRENZY - STIRRING_FRENZY) * progress ** 1.6
      );
      if (progress >= 1) clearInterval(ramp);
    }, 100);

    return () => {
      timers.forEach(clearTimeout);
      clearInterval(ramp);
    };
  }, [pace, reduceMotion, stage, anchor, quoteMs]);

  // The way back to the familiar's spot.
  useEffect(() => {
    if (phase !== 'returning') return;
    let cancelled = false;
    void getHomeRect().then((home) => {
      if (!cancelled && home) setTarget(home);
    });
    const timer = setTimeout(() => onDoneRef.current(), TIMING.returnMs * pace);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [phase, pace, getHomeRect]);

  const close = () => {
    if (phase === 'joined') setPhase('returning');
  };

  const after = (phases: Phase[]) => phases.includes(phase);
  const riftGone = after(['emerging', 'joined', 'returning']);
  const familiarShown = riftGone;
  const moveMs = reduceMotion
    ? 0
    : phase === 'whiteout'
      ? 0
      : (phase === 'returning' ? TIMING.returnMs : TIMING.moveMs) * pace;
  const scale = target.width / stage.width;
  const rayField = stage.width * 4.2;
  const raysScale = phase === 'rays' ? 0.85 : phase === 'whiteout' ? 1.6 : 0.15;
  const raysOpacity = phase === 'rays' || phase === 'whiteout' ? 1 : 0;

  const rays = useMemo(
    () =>
      rayLayers.map((layer, index) => {
        const half = rayField / 2;
        // The web's mask: circle sized to the corner, solid in the middle,
        // fading out at --ray-reach.
        const reach = (layer.reach / 100) * half * Math.SQRT2;
        return (
          <Animated.View
            key={index}
            style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${layer.from}deg` }] }]}>
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                !reduceMotion && {
                  animationName: layer.reverse ? spinBack : spinForward,
                  animationDuration: `${layer.spinS}s`,
                  animationIterationCount: 'infinite',
                  animationTimingFunction: 'linear',
                },
              ]}>
              <Svg width={rayField} height={rayField}>
                <Defs>
                  {layer.beams.map((beam, beamIndex) => (
                    <RadialGradient
                      key={beamIndex}
                      id={`ray-${index}-${beamIndex}`}
                      cx={half}
                      cy={half}
                      r={reach}
                      gradientUnits="userSpaceOnUse">
                      <Stop
                        offset="0.04"
                        stopColor={`rgb(${beam.color})`}
                        stopOpacity={beam.alpha}
                      />
                      <Stop
                        offset="0.4"
                        stopColor={`rgb(${beam.color})`}
                        stopOpacity={beam.alpha * 0.6}
                      />
                      <Stop offset="1" stopColor={`rgb(${beam.color})`} stopOpacity={0} />
                    </RadialGradient>
                  ))}
                </Defs>
                {layer.beams.map((beam, beamIndex) => (
                  <Path
                    key={beamIndex}
                    d={wedge(half, half, reach, beam.center - beam.half, beam.center + beam.half)}
                    fill={`url(#ray-${index}-${beamIndex})`}
                  />
                ))}
              </Svg>
            </Animated.View>
          </Animated.View>
        );
      }),
    [rayLayers, rayField, reduceMotion]
  );

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={close}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Continue">
        {/* The page dims as the rift rises, and brightens as the familiar goes home. */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.backdrop,
            {
              opacity: lifted && phase !== 'returning' ? 1 : 0,
              transitionProperty: 'opacity',
              transitionDuration: (phase === 'returning' ? TIMING.returnMs : TIMING.moveMs) * pace,
            },
          ]}
        />

        <FamiliarSplashArt
          name={familiarName}
          rarityLabel={rarityLabel}
          anchor={anchor}
          width={width}
          height={height}
          shown={phase === 'emerging' || phase === 'joined'}
          fadeMs={(phase === 'returning' ? TIMING.returnMs : TIMING.emergeMs) * pace}
        />

        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: stage.x,
            top: stage.y,
            width: stage.width,
            height: stage.height,
            transformOrigin: 'left top',
            transform: [
              { translateX: target.x - stage.x },
              { translateY: target.y - stage.y },
              { scale },
            ],
            transitionProperty: 'transform',
            transitionDuration: moveMs,
            transitionTimingFunction: cubicBezier(0.65, 0, 0.35, 1),
          }}>
          {/* The rays, layer on layer, from the heart of the rift. */}
          <Animated.View
            style={{
              position: 'absolute',
              left: stage.width / 2 - rayField / 2,
              top: stage.height / 2 - rayField / 2,
              width: rayField,
              height: rayField,
              opacity: riftGone ? 0 : raysOpacity,
              transform: [{ scale: raysScale }],
              transitionProperty: ['opacity', 'transform'],
              transitionDuration: [
                `${600 * pace}ms`,
                `${(phase === 'whiteout' ? TIMING.whiteoutMs : 1200) * pace}ms`,
              ],
              transitionTimingFunction: ['ease', cubicBezier(0.16, 1, 0.3, 1)],
            }}>
            {rays}
          </Animated.View>

          {!riftGone ? (
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                !reduceMotion &&
                  (phase === 'surging' || phase === 'rays') && {
                    animationName: phase === 'rays' ? SHAKE_HARD : SHAKE_SOFT,
                    animationDuration: phase === 'rays' ? '0.09s' : '0.16s',
                    animationIterationCount: 'infinite',
                    animationTimingFunction: 'linear',
                  },
              ]}>
              <KsetralRiftScene
                frenzy={frenzy}
                style={{
                  position: 'absolute',
                  top: -stage.height * 0.08,
                  right: -stage.width * 0.12,
                  bottom: -stage.height * 0.04,
                  left: -stage.width * 0.08,
                }}
              />
            </Animated.View>
          ) : null}

          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              {
                opacity: familiarShown ? 1 : 0,
                transform: [{ scale: familiarShown ? 1 : 0.9 }],
                transitionProperty: ['opacity', 'transform'],
                transitionDuration: TIMING.emergeMs * pace,
                transitionTimingFunction: cubicBezier(0.22, 1, 0.36, 1),
              },
            ]}>
            <FamiliarStage expression={QURINOA_EXPRESSION.IDLE} />
          </Animated.View>
        </Animated.View>

        {/* The whole screen turning white, and slowly clearing to show the familiar. */}
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.whiteout,
            {
              opacity: phase === 'whiteout' ? 1 : 0,
              transitionProperty: 'opacity',
              transitionDuration: (riftGone ? TIMING.emergeMs : TIMING.whiteoutMs) * pace,
              transitionTimingFunction: riftGone ? 'ease-out' : 'ease-in',
            },
          ]}
        />

        {words.length ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.quote,
              {
                opacity: quoteState === 'leaving' ? 0 : 1,
                transitionProperty: 'opacity',
                transitionDuration: TIMING.quoteOutMs * pace,
              },
            ]}
            accessibilityLiveRegion="polite"
            accessibilityLabel={quoteState === 'hidden' ? '' : words.join(' ')}>
            {words.map((word, index) => (
              <Animated.Text
                key={index}
                style={[
                  styles.quoteWord,
                  {
                    opacity: quoteState === 'hidden' ? 0 : 1,
                    transform: [{ translateY: quoteState === 'hidden' ? 9 : 0 }],
                    transitionProperty: ['opacity', 'transform'],
                    transitionDuration: TIMING.quoteFadeMs * pace,
                    transitionDelay: index * TIMING.quoteWordMs * pace,
                  },
                ]}>
                {word}
              </Animated.Text>
            ))}
          </Animated.View>
        ) : null}

        <Animated.Text
          style={[
            styles.message,
            {
              bottom: Math.max(40, height * 0.08) + insets.bottom,
              opacity: phase === 'joined' ? 1 : 0,
              transitionProperty: 'opacity',
              transitionDuration: phase === 'returning' ? 350 : 500,
            },
          ]}
          accessibilityLiveRegion="polite">
          {message.slice(0, typed)}
        </Animated.Text>
        <Animated.Text
          style={[
            styles.hint,
            {
              bottom: Math.max(16, height * 0.035) + insets.bottom,
              opacity: phase === 'joined' ? 1 : 0,
              transitionProperty: 'opacity',
              transitionDuration: 500,
              transitionDelay: phase === 'joined' ? 1500 : 0,
            },
          ]}>
          Tap anywhere to continue
        </Animated.Text>
        {phase === 'joined' ? (
          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={({ pressed }) => [
              styles.close,
              { top: insets.top + 12 },
              pressed && styles.closePressed,
            ]}>
            <Icon ios="xmark" android="close" size={20} color="#ffffff" />
          </Pressable>
        ) : null}
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    experimental_backgroundImage:
      'radial-gradient(circle at 50% 50%, rgba(30, 16, 64, 0.55) 0%, rgba(3, 4, 14, 0.82) 70%)',
  },
  whiteout: {
    experimental_backgroundImage:
      'radial-gradient(circle at 50% 50%, #ffffff 0%, #ffffff 45%, #f5f7ff 100%)',
  },
  quote: {
    position: 'absolute',
    left: '5%',
    right: '5%',
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignContent: 'center',
    justifyContent: 'center',
    columnGap: 8,
  },
  quoteWord: {
    fontFamily: SERIF,
    fontStyle: 'italic',
    fontWeight: '600',
    fontSize: 27,
    lineHeight: 36,
    color: '#3f2f86',
  },
  message: {
    position: 'absolute',
    left: '3%',
    right: '3%',
    textAlign: 'center',
    fontFamily: fonts.semibold,
    fontSize: 16.8,
    lineHeight: 24,
    letterSpacing: 0.3,
    color: '#f5f3ff',
    textShadowColor: 'rgba(167, 139, 250, 0.75)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 14,
  },
  hint: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'center',
    fontFamily: fonts.regular,
    fontSize: 15,
    letterSpacing: 1.2,
    color: 'rgba(237, 233, 254, 0.75)',
  },
  close: {
    position: 'absolute',
    right: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(237, 233, 254, 0.45)',
    backgroundColor: 'rgba(30, 27, 75, 0.28)',
  },
  closePressed: { backgroundColor: 'rgba(255, 255, 255, 0.18)' },
});
