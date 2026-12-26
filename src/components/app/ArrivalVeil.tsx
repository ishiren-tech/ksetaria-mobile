import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/*
 * The portal's dive ends in pitch black (PortalFlash); the app comes up out of
 * that black rather than showing its grey page before Home has drawn. Laid
 * over the whole shell as it first mounts, held a moment so the first page has
 * drawn underneath, then faded away and taken out.
 */

/** Long enough for the first page to draw behind it. */
const HOLD_MS = 250;
const FADE_MS = 650;

export function ArrivalVeil() {
  const still = useReducedMotion();
  const [gone, setGone] = useState(false);
  const opacity = useSharedValue(1);

  useEffect(() => {
    opacity.set(
      withDelay(
        HOLD_MS,
        withTiming(
          0,
          { duration: still ? 150 : FADE_MS, easing: Easing.out(Easing.cubic) },
          (finished) => {
            if (finished) scheduleOnRN(setGone, true);
          }
        )
      )
    );
  }, [opacity, still]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  if (gone) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.veil, style]} />
  );
}

const styles = StyleSheet.create({
  veil: { backgroundColor: '#000000' },
});
