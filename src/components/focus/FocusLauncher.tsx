import { StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pressable } from '@/components/Pressable';
import {
  JOURNEY_ICON_COLOR,
  JourneyRoundFace,
  useSpinThenRun,
} from '@/components/app/JourneyRoundFace';
import { Icon } from '@/components/ui';
import { formatFocusTime } from '@/lib/focusTimer';
import { useThemedStyles } from '@/lib/themeContext';
import type { Palette } from '@/theme';

import { FocusRing } from './FocusRing';
import { useFocus } from './FocusProvider';

/*
 * The Focus button, on Home: a round button dressed as Start Journey
 * (JourneyRoundFace), its rim running blue and purple, holding an hourglass.
 * It sits left of the familiar chat's ball, halfway between the screen's left
 * edge and the ball, level with it. While a session is on, the ring round it glows as the time
 * goes.
 */

const SIZE = 44;
/** The chat's ball (FamiliarLauncher), centred along the bottom. */
const CHAT_BALL = 60;

export function FocusLauncher() {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { openFocus, phase, elapsed, remainingMs } = useFocus();
  const active = phase !== 'idle';
  // The hourglass turns over first, then Focus opens.
  const { spin, run } = useSpinThenRun();
  // Halfway between the screen's left edge and the chat ball's.
  const middle = (width / 2 - CHAT_BALL / 2) / 2;

  return (
    <Pressable
      onPress={() => run(openFocus)}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={
        active ? `Open focus, ${formatFocusTime(remainingMs)} left` : 'Open focus timer'
      }
      style={({ pressed }) => [
        styles.button,
        {
          left: middle - SIZE / 2,
          // Level with the chat's ball, its middle on the same line.
          bottom: Math.max(insets.bottom, 12) + 8 + (CHAT_BALL - SIZE) / 2,
        },
        pressed && styles.pressed,
      ]}>
      <JourneyRoundFace size={SIZE} spin={spin}>
        <Icon ios="hourglass" android="hourglass_empty" size={19} color={JOURNEY_ICON_COLOR} />
      </JourneyRoundFace>
      {active ? <FocusRing size={SIZE + 8} width={2.5} progress={elapsed} glow={3} /> : null}
    </Pressable>
  );
}

const makeStyles = (_palette: Palette) =>
  StyleSheet.create({
    button: { position: 'absolute', width: SIZE, height: SIZE },
    // As Start Journey pressed: a little down, a little dimmer.
    pressed: { transform: [{ translateY: 1 }], opacity: 0.85 },
  });
