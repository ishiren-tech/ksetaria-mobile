import Constants from 'expo-constants';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, {
  Defs,
  FeGaussianBlur,
  Filter,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';

import { Pressable } from '@/components/Pressable';
import { useAuth } from '@/auth/AuthProvider';
import { DiveExit, FormError } from '@/components/auth/AuthUi';
import { PRIMARY_BUTTON_FACE } from '@/components/auth/authTheme';
import { RunningRim } from '@/components/auth/RunningRim';
import { LOGO_ASPECT, LOGO_LETTERS } from '@/components/auth/logo';
import { useLeavePage, usePageFade } from '@/components/auth/pageFade';
import { SERVER_CONNECTION_ERROR } from '@/lib/api';
import { useJourney } from '@/lib/journey';
import { fonts } from '@/theme';

/** The app's version (app.json) as major.minor, "1.0", shown quietly under the way in. */
const APP_VERSION = (Constants.expoConfig?.version ?? '').split('.').slice(0, 2).join('.');

/**
 * The first screen of every launch: the sky gate (drawn by the (auth) layout),
 * still clear of frost, and the way in. Signed in, "Start Journey" dives
 * through the portal into the app; signed out, it frosts the sky for sign-in.
 */
export default function StartScreen() {
  const { height, width } = useWindowDimensions();
  const { start, portal } = useJourney();
  // Someone already signed in goes on through the portal, as a sign-in does.
  const { state, resumeSession } = useAuth();
  /** Asking the server again, after it couldn't be reached at launch. */
  const [resuming, setResuming] = useState(false);
  const [unreached, setUnreached] = useState(false);
  // Someone signed out goes on to sign-in, once this page has faded out.
  const { leaving, leave } = useLeavePage();
  const pageFade = usePageFade(leaving, { startsShown: true });

  async function enter() {
    let { status } = state;
    if (status === 'unreachable') {
      setUnreached(false);
      setResuming(true);
      status = await resumeSession();
      setResuming(false);
      // Still signed in: they stay here to try again, not sent to sign-in.
      if (status === 'unreachable') return setUnreached(true);
    }
    if (status === 'signed-in') void start({ dive: true });
    else leave(() => void start());
  }

  // The app's opening: once per launch, KSETARIA's letters light up one by one
  // on the launch screen's black, then the black lifts off the gate as
  // the plain letters give way to the glowing logo, and the way in fades up.
  // Coming back to this screen later, all is there at once.
  const reduceMotion = useReducedMotion();
  const [intro] = useState(() => !introPlayed && !reduceMotion);
  /** The gate is open and the logo glowing: its letters may start to dim and brighten. */
  const [isLit, setLit] = useState(!intro);
  /** 0 → LETTERS_END: how far through the letters lighting up the opening is. */
  const letters = useSharedValue(intro ? 0 : LETTERS_END);
  /** 0 → 1: the black lifting, the glowing logo, spark and button arriving. */
  const reveal = useSharedValue(intro ? 0 : 1);
  const loaded = useRef(0);
  const begun = useRef(!intro);

  const play = () => {
    if (begun.current) return;
    begun.current = true;
    introPlayed = true;
    // The launch screen is the same black as the cover: lifting it now shows nothing yet.
    SplashScreen.hideAsync();
    const lighting = LETTERS_END * LETTER_FADE_MS;
    letters.value = withDelay(
      SPLASH_LIFT_MS,
      withTiming(LETTERS_END, { duration: lighting, easing: Easing.linear })
    );
    const revealAt = SPLASH_LIFT_MS + lighting + HOLD_MS;
    reveal.value = withDelay(
      revealAt,
      withTiming(1, { duration: REVEAL_MS, easing: Easing.inOut(Easing.cubic) })
    );
    setTimeout(() => setLit(true), revealAt + REVEAL_MS);
  };
  // Starts once every letter and the logo have loaded, so none of them pops in late.
  const onLoad = () => {
    loaded.current += 1;
    if (loaded.current === LOGO_LETTERS.length + GLOW_LETTERS.length) play();
  };
  // In case a load event never comes.
  useEffect(() => {
    if (!intro) {
      SplashScreen.hideAsync();
      return;
    }
    const timer = setTimeout(play, 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const revealStyle = useAnimatedStyle(() => ({ opacity: reveal.value }));
  const coverStyle = useAnimatedStyle(() => ({ opacity: 1 - reveal.value }));
  const logoWidth = Math.min(LOGO_MAX_WIDTH, width * LOGO_SHARE);

  return (
    <DiveExit style={styles.screen}>
      {intro ? <StatusBar style="light" /> : null}
      {/* The launch screen's black, over the gate while the name lights up. */}
      {intro ? <Animated.View style={[styles.cover, coverStyle]} pointerEvents="none" /> : null}
      <Animated.View style={[styles.flex, pageFade]}>
        <SafeAreaView style={styles.flex} edges={['top', 'bottom']}>
          {/* Centred on the ring, which sits 40% of the way down the sky. */}
          <View style={[styles.brand, { paddingBottom: height * 0.2 }]} pointerEvents="none">
            <View style={styles.title} accessibilityRole="header" accessibilityLabel="Ksetaria">
              <Logo
                width={logoWidth}
                intro={intro}
                letters={letters}
                reveal={reveal}
                isLit={isLit}
                onLoad={onLoad}
              />
              <Animated.View style={[styles.spark, revealStyle]} accessibilityElementsHidden>
                <SparkLine fadeFrom="left" />
                <View style={styles.sparkStar}>
                  <Svg width={STAR_SIZE} height={STAR_SIZE} viewBox="0 0 24 24">
                    {/* A four-pointed star with curved sides. */}
                    <Path
                      d="M12 0 C12.8 7.6 16.4 11.2 24 12 C16.4 12.8 12.8 16.4 12 24 C11.2 16.4 7.6 12.8 0 12 C7.6 11.2 11.2 7.6 12 0 Z"
                      fill={SPARK_STAR}
                    />
                  </Svg>
                </View>
                <SparkLine fadeFrom="right" />
              </Animated.View>
            </View>
          </View>
          <Animated.View style={[styles.actions, revealStyle]}>
            <View style={styles.enterGroup}>
              <FormError message={unreached ? SERVER_CONNECTION_ERROR : ''} />
              <EnterButton
                onPress={() => void enter()}
                disabled={portal !== 'idle' || leaving || resuming}
              />
            </View>
            {APP_VERSION ? <Text style={styles.version}>v{APP_VERSION}</Text> : null}
          </Animated.View>
        </SafeAreaView>
      </Animated.View>
    </DiveExit>
  );
}

/**
 * The KSETARIA logo, glowing. In the opening, the plain letters light up one by
 * one over it one by one, then fade as the glowing logo fades in beneath them.
 */
function Logo({
  width,
  intro,
  letters,
  reveal,
  isLit,
  onLoad,
}: {
  width: number;
  intro: boolean;
  letters: SharedValue<number>;
  reveal: SharedValue<number>;
  isLit: boolean;
  onLoad: () => void;
}) {
  const size = { width, height: width / LOGO_ASPECT };
  const glowStyle = useAnimatedStyle(() => ({ opacity: reveal.value }));
  const plainStyle = useAnimatedStyle(() => ({ opacity: 1 - reveal.value }));

  // Once lit, every second or so a few letters, picked at random, dim and come
  // back, like a sign's lamps breathing: each pick is counted in its slot.
  const reduceMotion = useReducedMotion();
  const [dims, setDims] = useState(() => GLOW_LETTERS.map(() => 0));
  useEffect(() => {
    if (!isLit || reduceMotion) return;
    let last: number[] = [];
    let timer: ReturnType<typeof setTimeout>;
    const dimSome = () => {
      // A few letters at a time, none of them the ones just dimmed.
      const howMany = DIM_MIN_LETTERS + Math.floor(Math.random() * DIM_EXTRA_LETTERS + 0.5);
      const fresh = GLOW_LETTERS.map((_, index) => index).filter((index) => !last.includes(index));
      // Never two side by side: each pick rules out its neighbours.
      const picks: number[] = [];
      let open = fresh;
      while (picks.length < howMany && open.length) {
        const pick = open[Math.floor(Math.random() * open.length)];
        picks.push(pick);
        open = open.filter((index) => Math.abs(index - pick) > 1);
      }
      last = picks;
      setDims((counts) =>
        counts.map((count, index) => (picks.includes(index) ? count + 1 : count))
      );
      timer = setTimeout(dimSome, DIM_GAP_MS + Math.random() * DIM_GAP_SPREAD_MS);
    };
    timer = setTimeout(dimSome, DIM_FIRST_MS);
    return () => clearTimeout(timer);
  }, [isLit, reduceMotion]);
  return (
    <View style={size} accessibilityElementsHidden>
      <Animated.View style={[styles.letter, glowStyle]}>
        {GLOW_LETTERS.map((source, index) => (
          <GlowLetter key={index} source={source} size={size} dims={dims[index]} onLoad={onLoad} />
        ))}
      </Animated.View>
      {intro ? (
        <Animated.View style={[styles.letter, size, plainStyle]}>
          {LOGO_LETTERS.map((source, index) => (
            <LogoLetter
              key={index}
              index={index}
              source={source}
              size={size}
              letters={letters}
              onLoad={onLoad}
            />
          ))}
        </Animated.View>
      ) : null}
    </View>
  );
}

/** One glowing letter: each time it is picked, it dims and brightens again, in its own time. */
function GlowLetter({
  source,
  size,
  dims,
  onLoad,
}: {
  source: number;
  size: { width: number; height: number };
  dims: number;
  onLoad: () => void;
}) {
  const light = useSharedValue(1);
  useEffect(() => {
    if (!dims) return;
    // Each letter in a batch keeps its own time: when it starts, how fast it
    // goes, and how far it dims are a little different every time.
    const low = DIM_LOW + Math.random() * DIM_LOW_SPREAD;
    const pace = 0.7 + Math.random() * 0.6;
    light.value = withDelay(
      Math.random() * DIM_START_SPREAD_MS,
      withSequence(
        withTiming(low, { duration: DIM_DOWN_MS * pace, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: DIM_UP_MS * pace, easing: Easing.inOut(Easing.sin) })
      )
    );
  }, [dims, light]);
  const style = useAnimatedStyle(() => ({ opacity: light.value }));
  return (
    <Animated.View style={[styles.letter, style]}>
      <Image source={source} style={size} onLoad={onLoad} />
    </Animated.View>
  );
}

/** One plain letter: fades in as it settles up into place, slowing as it lands. */
function LogoLetter({
  index,
  source,
  size,
  letters,
  onLoad,
}: {
  index: number;
  source: number;
  size: { width: number; height: number };
  letters: SharedValue<number>;
  onLoad: () => void;
}) {
  const style = useAnimatedStyle(() => {
    const start = index * LETTER_STAGGER;
    const p = interpolate(letters.value, [start, start + 1], [0, 1], 'clamp');
    const settle = 1 - (1 - p) * (1 - p);
    return { opacity: p, transform: [{ translateY: (1 - settle) * 8 }] };
  });
  return (
    <Animated.View style={[styles.letter, style]}>
      <Image source={source} style={size} onLoad={onLoad} />
    </Animated.View>
  );
}

/** One of the spark's lines: white over a soft lavender glow, both fading away from the star. */
function SparkLine({ fadeFrom }: { fadeFrom: 'left' | 'right' }) {
  const [width, setWidth] = useState(0);
  // Strongest by the star, gone at the far end.
  const [from, to] = fadeFrom === 'left' ? [0, 1] : [1, 0];
  const mid = LINE_BOX / 2;
  return (
    <View style={styles.sparkLine} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width ? (
        <Svg width={width} height={LINE_BOX}>
          <Defs>
            <LinearGradient id={`core-${fadeFrom}`} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#ffffff" stopOpacity={0.95 * from} />
              <Stop offset="1" stopColor="#ffffff" stopOpacity={0.95 * to} />
            </LinearGradient>
            <LinearGradient id={`glow-${fadeFrom}`} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={SPARK_GLOW} stopOpacity={from} />
              <Stop offset="1" stopColor={SPARK_GLOW} stopOpacity={to} />
            </LinearGradient>
            <Filter
              id={`blur-${fadeFrom}`}
              filterUnits="userSpaceOnUse"
              x={0}
              y={0}
              width={width}
              height={LINE_BOX}>
              <FeGaussianBlur stdDeviation={3.5} />
            </Filter>
          </Defs>
          {/* The glow: a band blurred soft on every side, kept in from the ends so
              the blur has room to fade before the edge. */}
          <Rect
            x={GLOW_INSET}
            y={mid - 4}
            width={Math.max(0, width - GLOW_INSET * 2)}
            height={8}
            fill={`url(#glow-${fadeFrom})`}
            filter={`url(#blur-${fadeFrom})`}
          />
          <Rect
            x={0}
            y={mid - 0.75}
            width={width}
            height={1.5}
            rx={0.75}
            fill={`url(#core-${fadeFrom})`}
          />
        </Svg>
      ) : null}
    </View>
  );
}

/** The way in: a dark pill whose thin rim runs with blue and purple light. */
function EnterButton({ onPress, disabled }: { onPress: () => void; disabled: boolean }) {
  // About half the screen's width, as in the design.
  const { width: screenWidth } = useWindowDimensions();
  const buttonWidth = Math.round(Math.min(ENTER_MAX_WIDTH, screenWidth * ENTER_SHARE));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Start Journey"
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.enter,
        pressed && styles.enterPressed,
        disabled && styles.enterDisabled,
      ]}>
      <View style={[styles.enterRim, { width: buttonWidth }]}>
        <View style={styles.enterFace}>
          <Text style={styles.enterLabel}>Start Journey</Text>
        </View>
        <RunningRim />
      </View>
    </Pressable>
  );
}

/** Start Journey's width, as a share of the screen's, and at most. */
const ENTER_SHARE = 0.48;
const ENTER_MAX_WIDTH = 232;
/** The opening has played this launch: later visits show the logo at once. */
let introPlayed = false;
/** The letters' dimming: the first batch soon after the gate opens, then one every 0.65–1.15 s. */
const DIM_FIRST_MS = 400;
const DIM_GAP_MS = 650;
const DIM_GAP_SPREAD_MS = 500;
/** Two or three letters a batch, each starting within 0.35 s of the others. */
const DIM_MIN_LETTERS = 2;
const DIM_EXTRA_LETTERS = 1;
const DIM_START_SPREAD_MS = 350;
/** Down to 35–55% in about 0.5 s, back up in about 0.65 s (each letter 0.7–1.3× that). */
const DIM_LOW = 0.35;
const DIM_LOW_SPREAD = 0.2;
const DIM_DOWN_MS = 500;
const DIM_UP_MS = 650;
/**
 * The logo's letters again, for the logo that stays once the opening is over;
 * each dims and brightens on its own while the plain ones above have faded.
 */
const GLOW_LETTERS = LOGO_LETTERS;
const LOGO_MAX_WIDTH = 300;
/** The logo's width as a share of the screen's, so it sits inside the ring. */
const LOGO_SHARE = 0.58;
/** Each letter's fade, and the next one starting a third of the way through it. */
const LETTER_FADE_MS = 420;
const LETTER_STAGGER = 1 / 3;
const LETTERS_END = (LOGO_LETTERS.length - 1) * LETTER_STAGGER + 1;
/** Most of the launch screen's fade, so the first letter isn't lit behind it. */
const SPLASH_LIFT_MS = 400;
/** The whole name held a moment before the gate opens round it. */
const HOLD_MS = 600;
const REVEAL_MS = 900;
/** The launch screen's colour (app.json), so the opening follows on from it unseen. */
const LAUNCH_BLACK = '#000000';
/** The spark's own glow: a soft lavender, so the star and lines read as lit. */
const SPARK_GLOW = 'rgb(180, 168, 255)';
const sparkGlow = (alpha: number) => `rgba(180, 168, 255, ${alpha})`;
/** A spark line's box: tall enough for its blurred glow. */
const LINE_BOX = 30;
const GLOW_INSET = 8;
const STAR_SIZE = 26;
const SPARK_STAR = '#ece8ff';

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  brand: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
  },
  title: { alignItems: 'center', width: '100%' },
  cover: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: LAUNCH_BLACK,
  },
  letter: { position: 'absolute', top: 0, left: 0 },
  spark: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '82%',
    marginTop: 6,
  },
  sparkLine: { flex: 1, height: LINE_BOX },
  sparkStar: {
    // A wide halo, its extra room taken back so the lines still meet the star.
    padding: 22,
    margin: -14,
    // Its own light: a soft halo fading out from its middle.
    experimental_backgroundImage: `radial-gradient(circle, ${sparkGlow(0.6)} 0%, ${sparkGlow(0.2)} 35%, ${sparkGlow(0)} 70%)`,
  },
  // The rim: the running light shows through this much padding round the face.
  enter: { borderRadius: 999, boxShadow: '0 0 18px rgba(120, 110, 255, 0.28)' },
  // Room for the running rim (RunningRim), drawn over this padding.
  enterRim: { borderRadius: 999, padding: 1.5 },
  enterFace: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 34,
    borderRadius: 999,
    experimental_backgroundImage: PRIMARY_BUTTON_FACE,
  },
  enterPressed: { transform: [{ translateY: 1 }], opacity: 0.85 },
  enterDisabled: { opacity: 0.6 },
  enterLabel: {
    fontFamily: fonts.light,
    fontSize: 16,
    letterSpacing: 0.3,
    color: '#ffffff',
  },
  actions: {
    marginTop: 'auto',
    paddingHorizontal: 28,
    paddingBottom: 14,
    width: '100%',
    maxWidth: 456,
    alignSelf: 'center',
    // The short pill sits in the middle.
    alignItems: 'center',
    gap: 40,
  },
  enterGroup: { alignItems: 'center', gap: 18 },
  version: {
    fontFamily: fonts.regular,
    fontSize: 12,
    letterSpacing: 0.4,
    color: 'rgba(255, 255, 255, 0.38)',
  },
});
