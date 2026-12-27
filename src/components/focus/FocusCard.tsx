import { BlurView } from 'expo-blur';
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
  type RefObject,
} from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { Pressable } from '@/components/Pressable';
import { useSignedInUser } from '@/auth/AuthProvider';
import {
  FullPageModal,
  FullPageScreen,
  PageHeaderIcon,
  usePageBottomPadding,
} from '@/components/app/FullPage';
import { SelectField, type SelectOption } from '@/components/app/HeaderControls';
import { useClickReaction } from '@/components/familiar/FamiliarAtHome';
import { useFamiliarChat, type SpotRect } from '@/components/familiar/FamiliarChatProvider';
import { FamiliarStage } from '@/components/familiar/FamiliarStage';
import { Icon, Text } from '@/components/ui';
import { hasFamiliarAccess } from '@/lib/familiar';
import { QURINOA_EXPRESSION } from '@/lib/familiars/qurinoa';
import {
  FOCUS_MAX_HOURS,
  FOCUS_MAX_ROUNDS,
  describeFocusLength,
  formatFocusTime,
  type FocusPhase,
} from '@/lib/focusTimer';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import { fonts, type Palette } from '@/theme';

import { FocusRing, QURINOA_BLUE } from './FocusRing';
import { useFocus } from './FocusProvider';
import { TimeWheels } from './TimeWheels';

/*
 * Focus, as a full page in Settings' and Profile's design (FullPage), opened
 * from the hourglass button beside the familiar chat's. It opens as the chat
 * does: the page fades in while the familiar flies over from her spot on Home
 * into the ring (off Home she steps up out of the blur), and closing flies
 * her back. Inside: the familiar in a grey ring that Qurinoa's blue glow
 * flows round as the time goes, the time under her, then how long on the
 * iPhone's hour, minute and second wheels, Repeat and Circles side by side
 * (one or the other: Repeat goes on until stopped, counting the circles up;
 * Circles sets 1 to 10 rounds, counted off), and Pause and Start as icons.
 * Pause turns into Stop once paused, to go back to the wheels. When the last
 * circle ends, everything goes back to its defaults.
 * Closing the page leaves a session running (FocusProvider). Nothing is saved.
 */

type IconNames = Pick<ComponentProps<typeof Icon>, 'ios' | 'android'>;

const DIAL = 320;
/** Below the status bar, clear of the close button: no title, as in the chat. */
const TOP_GAP = 60;
/** The wheels' faint outer rows tuck up under the status line. */
const WHEELS_TUCK = 20;
/** Her frame, as large as in the chat (its 360-high stage, in her art's proportions). */
const FAMILIAR_HEIGHT = 360;
const FAMILIAR_WIDTH = (FAMILIAR_HEIGHT * 1500) / 1860;
/** Her body sits low in her frame (ears above it): lift it so her body centres in the ring. */
const BODY_LIFT = FAMILIAR_HEIGHT * 0.15;
/** How long to wait for her first frame before opening without her. */
const READY_FALLBACK_MS = 900;
/** The chat's timings: the page fading, her slipping away off Home, and flying home. */
const CHROME_IN_MS = 240;
const CHROME_FADE_MS = 260;
const AWAY_MS = 380;
const HOME_MS = 420;
/** Landing on Home: its copy shows and wakes under hers, then hers fades (as the chat does). */
const HANDOFF_WAKE_MS = 60;
const HANDOFF_FADE_MS = 140;

/** 0 (not set), or 1 to 10 rounds. */
const CIRCLE_OPTIONS: SelectOption<number>[] = [
  { value: 0, label: '0' },
  ...Array.from({ length: FOCUS_MAX_ROUNDS }, (_, index) => ({
    value: index + 1,
    label: String(index + 1),
  })),
];

export function FocusCard() {
  const { isOpen, from, closeFocus } = useFocus();
  // Back (Android) asks the page to close, so she can fly home first.
  const requestCloseRef = useRef<(() => void) | null>(null);
  return (
    <FullPageModal
      visible={isOpen}
      animation="none"
      onClose={() => (requestCloseRef.current ? requestCloseRef.current() : closeFocus())}>
      <FocusContent from={from} onClose={closeFocus} requestCloseRef={requestCloseRef} />
    </FullPageModal>
  );
}

function FocusContent({
  from,
  onClose,
  requestCloseRef,
}: {
  from: SpotRect | null;
  onClose: () => void;
  requestCloseRef: RefObject<(() => void) | null>;
}) {
  const styles = useThemedStyles(makeStyles);
  const bottomPadding = usePageBottomPadding(16);
  const insets = useSafeAreaInsets();
  const { user } = useSignedInUser();
  const withFamiliar = hasFamiliarAccess(user.subscription);
  const focus = useFocus();
  const { phase, round, repeat, rounds, totalSeconds, remainingMs } = focus;
  const active = phase !== 'idle';
  const stoppable = phase === 'paused';
  const circlesSet = rounds > 0;
  // Locked through a session, and each by the other: Repeat or Circles, not both.
  const repeatLocked = active || circlesSet;
  const circlesLocked = active || repeat;
  const { frameRef, onFrameLayout, onReady, placed, familiarStyle, shown, chrome, close } =
    useFlight({
      from,
      withFamiliar,
      onClose,
    });
  useEffect(() => {
    requestCloseRef.current = () => void close();
    return () => {
      requestCloseRef.current = null;
    };
  });

  return (
    <FullPageScreen
      label="Focus"
      backdrop="chat"
      shown={shown}
      actions={
        <PageHeaderIcon
          ios="xmark"
          android="close"
          label="Close focus"
          onPress={() => void close()}
        />
      }>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[{ paddingTop: insets.top + TOP_GAP }, bottomPadding]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.body}>
          <View style={styles.stage}>
            <View style={styles.dial}>
              <Animated.View style={[StyleSheet.absoluteFill, chrome]} pointerEvents="none">
                <FocusRing size={DIAL} width={8} progress={focus.elapsed} glow={10} />
              </Animated.View>
              {withFamiliar ? (
                <Animated.View
                  ref={frameRef}
                  collapsable={false}
                  onLayout={onFrameLayout}
                  style={[styles.familiar, familiarStyle, !placed && styles.hidden]}>
                  <FocusFamiliar phase={phase} cheering={focus.cheering} onReady={onReady} />
                </Animated.View>
              ) : (
                <Animated.View style={chrome}>
                  <Icon ios="hourglass" android="hourglass_empty" size={76} color={QURINOA_BLUE} />
                </Animated.View>
              )}
            </View>
            <Animated.View style={[styles.stage, chrome]}>
              <Text
                style={styles.time}
                accessibilityRole="timer"
                accessibilityLabel={`${formatFocusTime(remainingMs)} left`}>
                {formatFocusTime(remainingMs)}
              </Text>
              <Text style={styles.status}>
                {statusLine(phase, round, repeat, rounds, totalSeconds, focus.finished)}
              </Text>
            </Animated.View>
          </View>

          {/* The wheels on the page itself, no box round them. Through a
              session everything stays in view, only dimmed and locked. */}
          <Animated.View style={[chrome, styles.wheels]}>
            <View
              style={active && styles.off}
              pointerEvents={active ? 'none' : 'auto'}
              accessibilityState={{ disabled: active }}>
              <TimeWheels
                hours={focus.hours}
                minutes={focus.minutes}
                seconds={focus.seconds}
                maxHours={FOCUS_MAX_HOURS}
                onHours={focus.setHours}
                onMinutes={focus.setMinutes}
                onSeconds={focus.setSeconds}
              />
            </View>
          </Animated.View>

          <Animated.View style={[styles.section, chrome]}>
            {/* Repeat and Circles side by side, one or the other: Repeat goes on
                until stopped, counting the circles up; Circles sets how many. */}
            <View style={styles.optionRow}>
              <View
                style={[styles.option, repeatLocked && styles.off]}
                pointerEvents={repeatLocked ? 'none' : 'auto'}
                accessibilityState={{ disabled: repeatLocked }}>
                <Text style={styles.optionLabel}>Repeat</Text>
                <Toggle label="Repeat" value={repeat} onChange={focus.setRepeat} />
              </View>
              <View style={styles.optionDivider} />
              <View style={styles.option}>
                <Text style={[styles.optionLabel, circlesLocked && styles.off]}>Circles</Text>
                <View
                  style={circlesLocked && styles.off}
                  pointerEvents={circlesLocked ? 'none' : 'auto'}
                  accessibilityState={{ disabled: circlesLocked }}>
                  <SelectField
                    value={rounds}
                    options={CIRCLE_OPTIONS}
                    onChange={focus.setRounds}
                    accessibilityLabel="Circles"
                    style={styles.circlesField}
                  />
                </View>
              </View>
            </View>
          </Animated.View>

          {/* Pause (Stop once paused) on the left, Start on the right. */}
          <Animated.View style={[styles.actions, chrome]}>
            {stoppable ? (
              <IconButton label="Stop" ios="stop.fill" android="stop" onPress={focus.reset} />
            ) : (
              <IconButton
                label="Pause"
                ios="pause.fill"
                android="pause"
                disabled={phase !== 'running'}
                onPress={focus.pause}
              />
            )}
            <IconButton
              label={phase === 'paused' ? 'Resume' : 'Start'}
              ios="play.fill"
              android="play_arrow"
              disabled={phase === 'running' || totalSeconds === 0}
              onPress={phase === 'paused' ? focus.resume : focus.start}
            />
          </Animated.View>
        </View>
      </ScrollView>
    </FullPageScreen>
  );
}

/**
 * The chat's entrance and exit, for Focus. Opening: the page fades in while
 * she springs from where she stood on Home into the ring (off Home, she
 * steps up out of the blur). Closing: the page fades while she flies back
 * to her spot, and Home's copy takes over as she lands; off Home she slips
 * away past the right edge first.
 */
function useFlight({
  from,
  withFamiliar,
  onClose,
}: {
  from: SpotRect | null;
  withFamiliar: boolean;
  onClose: () => void;
}) {
  const { setElsewhere, setComingHome, measureHomeSpot } = useFamiliarChat();
  const reduceMotion = useReducedMotion();
  const { width: screenWidth } = useWindowDimensions();
  const frameRef = useRef<ComponentRef<typeof View>>(null);
  const moving = withFamiliar && !reduceMotion;

  // Where she starts, as an offset from her place in the ring, and how far along she is.
  const flight = useSharedValue({ dx: 0, dy: 0, scale: 1 });
  const progress = useSharedValue(moving ? 0 : 1);
  const appear = useSharedValue(moving && !from ? 0 : 1);
  const handoff = useSharedValue(1);
  // She sets off once her place here is measured and her first frame is
  // drawn. Home's copy hides a couple of frames later, once this one is surely
  // on screen over it: the page is its own native window and can show a frame
  // after Home does, which left a frame with neither of them (a flicker).
  const [placed, setPlaced] = useState(!moving);
  const start = useRef({ measured: false, ready: false, launched: false });
  const handOverFrame = useRef(0);
  const launch = () => {
    const step = start.current;
    if (step.launched || !step.measured || !step.ready) return;
    step.launched = true;
    setPlaced(true);
    handOverFrame.current = requestAnimationFrame(() => {
      handOverFrame.current = requestAnimationFrame(() => {
        handOverFrame.current = 0;
        setElsewhere(true);
      });
    });
    if (!from) appear.set(withTiming(1, { duration: 300 }));
    progress.set(
      from
        ? withSpring(1, { damping: 17, stiffness: 120, mass: 0.9 })
        : withSpring(1, { damping: 15, stiffness: 140 })
    );
  };
  const onFrameLayout = () => {
    if (!moving || start.current.measured) return;
    if (!from) {
      // Off Home: up out of the blur, as the chat's comeForward.
      flight.set({ dx: 0, dy: 70, scale: 0.55 });
      start.current.measured = true;
      return launch();
    }
    frameRef.current?.measureInWindow((x, y, width, height) => {
      if (width && height) {
        // Home draws her whole frame inside its cell, as large as it fits.
        const fit = Math.min(from.width / width, from.height / height);
        flight.set({
          dx: from.x + from.width / 2 - (x + width / 2),
          dy: from.y + from.height / 2 - (y + height / 2),
          scale: fit,
        });
      }
      start.current.measured = true;
      launch();
    });
  };
  const onReady = () => {
    start.current.ready = true;
    launch();
  };
  // Should her art never load, the page still opens with her place empty.
  const launchRef = useRef(launch);
  useEffect(() => {
    launchRef.current = launch;
  });
  useEffect(() => {
    if (!moving) return;
    const fallback = setTimeout(() => {
      start.current.ready = true;
      launchRef.current();
    }, READY_FALLBACK_MS);
    return () => clearTimeout(fallback);
  }, [moving]);
  const familiar = useAnimatedStyle(() => {
    const left = 1 - progress.value;
    return {
      opacity: handoff.value * appear.value,
      transform: [
        { translateX: flight.value.dx * left },
        { translateY: flight.value.dy * left },
        { scale: flight.value.scale + (1 - flight.value.scale) * progress.value },
      ],
    };
  });

  // Everything but her: the frost, the ring, the words and the controls.
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(withTiming(1, { duration: reduceMotion ? 0 : CHROME_IN_MS }));
  }, [shown, reduceMotion]);
  const chrome = useAnimatedStyle(() => ({ opacity: shown.value }));

  // While the page is open she is here, not on Home (from launch, when she flies).
  useEffect(() => {
    if (!withFamiliar) return;
    if (!moving) setElsewhere(true);
    const frame = handOverFrame;
    return () => {
      // A hand-over still waiting must not hide her on Home once this has gone.
      cancelAnimationFrame(frame.current);
      setElsewhere(false);
    };
  }, [withFamiliar, moving, setElsewhere]);

  const closing = useRef(false);
  const finish = () => {
    setElsewhere(false);
    onClose();
  };
  const fadeOutAndFinish = () => {
    shown.set(withTiming(0, { duration: reduceMotion ? 0 : CHROME_FADE_MS }));
    setTimeout(finish, reduceMotion ? 0 : CHROME_FADE_MS);
  };
  const handBackHome = () => {
    setElsewhere(false);
    handoff.set(
      withDelay(
        HANDOFF_WAKE_MS,
        withTiming(0, { duration: HANDOFF_FADE_MS }, (done) => {
          if (done) scheduleOnRN(onClose);
        })
      )
    );
  };
  const close = async () => {
    if (closing.current) return;
    closing.current = true;
    if (!moving) return fadeOutAndFinish();
    const home = await measureHomeSpot();
    // Measured as she stands now, at full size and in place.
    const frame = await new Promise<SpotRect | null>((resolve) => {
      if (!frameRef.current) return resolve(null);
      frameRef.current.measureInWindow((x, y, width, height) =>
        resolve(width ? { x, y, width, height } : null)
      );
    });
    if (!frame) return fadeOutAndFinish();
    progress.set(1);
    appear.set(1);
    if (!home) {
      // Past the right edge of the screen, the page fading behind her.
      flight.set({ dx: screenWidth - frame.x + 24, dy: 0, scale: 1 });
      progress.set(withTiming(0, { duration: AWAY_MS, easing: Easing.in(Easing.cubic) }));
      return fadeOutAndFinish();
    }
    // Home's copy wakes (still hidden) for the flight, so it's current on landing.
    setComingHome(true);
    shown.set(withTiming(0, { duration: CHROME_FADE_MS }));
    flight.set({
      dx: home.x + home.width / 2 - (frame.x + frame.width / 2),
      dy: home.y + home.height / 2 - (frame.y + frame.height / 2),
      scale: Math.min(home.width / frame.width, home.height / frame.height),
    });
    progress.set(
      withTiming(0, { duration: HOME_MS }, (done) => {
        if (done) scheduleOnRN(handBackHome);
      })
    );
  };

  return {
    frameRef,
    onFrameLayout,
    onReady,
    placed,
    familiarStyle: familiar,
    shown,
    chrome,
    close,
  };
}

function statusLine(
  phase: FocusPhase,
  round: number,
  repeat: boolean,
  rounds: number,
  totalSeconds: number,
  finished: boolean
) {
  if (phase === 'idle') {
    if (finished) return 'Done! Nice focus.';
    return totalSeconds
      ? `Focus for ${describeFocusLength(totalSeconds)}`
      : 'Pick how long to focus';
  }
  if (phase === 'paused') return 'Paused';
  if (repeat) return `Focusing · circle ${round}`;
  return rounds > 0 ? `Focusing · circle ${Math.min(round, rounds)} of ${rounds}` : 'Focusing…';
}

/** Calm while you focus, thoughtful when paused, laughing as a round ends, smiling when done. */
function FocusFamiliar({
  phase,
  cheering,
  onReady,
}: {
  phase: FocusPhase;
  cheering: boolean;
  onReady: () => void;
}) {
  const { reaction, reactionKey, onPress } = useClickReaction();
  const resting = cheering
    ? QURINOA_EXPRESSION.LAUGH
    : phase === 'paused'
      ? QURINOA_EXPRESSION.THINKING
      : QURINOA_EXPRESSION.IDLE;
  return (
    <FamiliarStage
      expression={reaction ?? resting}
      expressionKey={reactionKey}
      onCharacterPress={onPress}
      onReady={onReady}
    />
  );
}

/** The header's add button, widened, with only its icon: frosted glass, edged and tinted grey. */
function IconButton({
  label,
  ios,
  android,
  disabled = false,
  onPress,
}: IconNames & { label: string; disabled?: boolean; onPress: () => void }) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.glass,
        pressed && styles.glassPressed,
        disabled && styles.disabled,
      ]}>
      <BlurView style={StyleSheet.absoluteFill} intensity={30} tint={palette.blurTint} />
      <View style={[StyleSheet.absoluteFill, styles.glassTint]} />
      <Icon ios={ios} android={android} size={20} color={ADD_COLOR} />
    </Pressable>
  );
}

/** Settings' switch: a pill whose thumb slides right, grey when on. */
function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={() => onChange(!value)}
      hitSlop={10}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      style={[styles.switch, value && styles.switchOn]}>
      <Animated.View
        style={[
          styles.thumb,
          {
            transform: [{ translateX: value ? SWITCH_TRAVEL : 0 }],
            transitionProperty: 'transform',
            transitionDuration: 200,
          },
        ]}
      />
    </Pressable>
  );
}

/** The header add button's grey (HeaderControls). */
const ADD_COLOR = '#a1a1aa';
const SWITCH_WIDTH = 41.6;
const THUMB = 17.6;
const SWITCH_PAD = 2.9;
const SWITCH_TRAVEL = SWITCH_WIDTH - THUMB - SWITCH_PAD * 2 - 2;

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  // Settings' text colours.
  const MUTED = light ? 'rgba(51, 65, 85, 0.78)' : 'rgba(226, 232, 240, 0.78)';
  const LABEL = light ? 'rgba(15, 23, 42, 0.782)' : 'rgba(248, 250, 252, 0.92)';
  const LINE = light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)';
  return StyleSheet.create({
    scroll: { flex: 1 },
    body: { marginHorizontal: 12, gap: 12 },

    stage: { alignItems: 'center' },
    wheels: { marginTop: -WHEELS_TUCK },
    dial: { width: DIAL, height: DIAL, alignItems: 'center', justifyContent: 'center' },
    familiar: {
      position: 'absolute',
      width: FAMILIAR_WIDTH,
      height: FAMILIAR_HEIGHT,
      left: (DIAL - FAMILIAR_WIDTH) / 2,
      top: (DIAL - FAMILIAR_HEIGHT) / 2 - BODY_LIFT,
    },
    hidden: { opacity: 0 },
    time: {
      marginTop: 6,
      fontFamily: fonts.bold,
      fontSize: 44,
      lineHeight: 52,
      letterSpacing: -1,
      fontVariant: ['tabular-nums'],
      color: palette.text,
    },
    status: { fontFamily: fonts.medium, fontSize: 14.5, color: MUTED },

    // Settings' section box.
    section: {
      paddingHorizontal: 16,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: LINE,
      backgroundColor: light ? 'rgba(255, 255, 255, 0.72)' : 'rgba(15, 23, 42, 0.22)',
    },

    optionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 14,
      minHeight: 52,
      paddingVertical: 10,
    },
    option: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    optionDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', backgroundColor: LINE },
    optionLabel: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 18, color: LABEL },
    off: { opacity: 0.45 },
    circlesField: { width: 60 },
    switch: {
      width: SWITCH_WIDTH,
      height: 23.2,
      justifyContent: 'center',
      paddingHorizontal: SWITCH_PAD,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.153)' : 'rgba(255, 255, 255, 0.18)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
    },
    // On: the buttons' grey, not Settings' violet.
    switchOn: { borderColor: ADD_COLOR, backgroundColor: ADD_COLOR },
    thumb: {
      width: THUMB,
      height: THUMB,
      borderRadius: 999,
      backgroundColor: light ? '#1e293b' : '#f8fafc',
    },

    actions: { flexDirection: 'row', gap: 10 },
    // HeaderAddButton, widened.
    glass: {
      flex: 1,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: ADD_COLOR,
      overflow: 'hidden',
    },
    glassTint: { backgroundColor: `${ADD_COLOR}22` },
    glassPressed: { opacity: 0.7 },
    disabled: { opacity: 0.4 },
  });
};
