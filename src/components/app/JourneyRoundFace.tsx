import { useCallback, useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { RunningRim } from '@/components/auth/RunningRim';
import { PRIMARY_BUTTON_FACE } from '@/components/auth/authTheme';

/*
 * A round button's face as Start Journey's pill (app/(auth)/start.tsx): dark
 * glass under a thin blue rim with purple light running round it, in a soft
 * lavender glow. Home's Focus and spark buttons wear it. Pressed, the icon
 * turns once round (useSpinThenRun) before what the button opens comes up.
 */

/** The rim's width: the running light shows through this much padding. */
const RIM = 1.5;
/** One turn of the icon, before the page opens. */
const SPIN_MS = 450;

export function JourneyRoundFace({
  size,
  spin,
  children,
}: {
  size: number;
  /** The icon's turn, 0 to 1, from useSpinThenRun. */
  spin?: SharedValue<number>;
  children: ReactNode;
}) {
  const turn = useAnimatedStyle(() => ({
    transform: [{ rotate: `${(spin ? spin.value : 0) * 360}deg` }],
  }));
  return (
    <View style={[styles.rim, { width: size, height: size, borderRadius: size / 2 }]}>
      <View style={[styles.face, { borderRadius: (size - RIM * 2) / 2 }]}>
        <Animated.View style={turn}>{children}</Animated.View>
      </View>
      <RunningRim strokeWidth={RIM} />
    </View>
  );
}

/**
 * A press that turns the icon once round, then does what the button is for.
 * Presses during the turn are ignored; with reduced motion it acts at once.
 */
export function useSpinThenRun() {
  const spin = useSharedValue(0);
  const still = useReducedMotion();
  const spinning = useRef(false);
  const run = useCallback(
    (action: () => void) => {
      if (spinning.current) return;
      if (still) return action();
      spinning.current = true;
      const done = () => {
        spinning.current = false;
        action();
      };
      spin.set(0);
      spin.set(
        withTiming(1, { duration: SPIN_MS, easing: Easing.inOut(Easing.cubic) }, (finished) => {
          if (finished) scheduleOnRN(done);
        })
      );
    },
    [spin, still]
  );
  return { spin, run };
}

/** Start Journey's label colour, for what the face holds. */
export const JOURNEY_ICON_COLOR = '#ffffff';

const styles = StyleSheet.create({
  // Start Journey's glow.
  rim: { padding: RIM, boxShadow: '0 0 18px rgba(120, 110, 255, 0.28)' },
  face: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    experimental_backgroundImage: PRIMARY_BUTTON_FACE,
  },
});
