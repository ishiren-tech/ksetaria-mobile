import { useState } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pressable } from '@/components/Pressable';
import { TypewriterMessagePopup } from '@/components/app/TypewriterMessagePopup';
import {
  JOURNEY_ICON_COLOR,
  JourneyRoundFace,
  useSpinThenRun,
} from '@/components/app/JourneyRoundFace';
import { Icon } from '@/components/ui';
import { useThemedStyles } from '@/lib/themeContext';
import type { Palette } from '@/theme';

/*
 * The spark button, on Home: Focus's twin (components/focus/FocusLauncher),
 * a round button dressed as Start Journey (JourneyRoundFace), its rim running
 * blue and purple, holding a sparkle. It sits right of the familiar chat's
 * ball, halfway between the ball and the screen's right edge, level with it. What it opens is still to come: for now, the same
 * notification as the shop's, saying it's coming soon.
 */

const SIZE = 44;
/** The chat's ball (FamiliarLauncher), centred along the bottom. */
const CHAT_BALL = 60;

const MESSAGE_TITLE = 'NOTIFICATION';
const MESSAGE_PARAGRAPHS = ['Coming Soon!'];

export function SparkLauncher() {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  // The sparkle turns once round first, then the message opens.
  const { spin, run } = useSpinThenRun();
  // Halfway between the chat ball's right edge and the screen's.
  const middle = (width / 2 - CHAT_BALL / 2) / 2;

  return (
    <>
      <Pressable
        onPress={() => run(() => setOpen(true))}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="Spark"
        style={({ pressed }) => [
          styles.button,
          {
            right: middle - SIZE / 2,
            // Level with the chat's ball, its middle on the same line.
            bottom: Math.max(insets.bottom, 12) + 8 + (CHAT_BALL - SIZE) / 2,
          },
          pressed && styles.pressed,
        ]}>
        <JourneyRoundFace size={SIZE} spin={spin}>
          <Icon ios="sparkle" android="auto_awesome" size={24} color={JOURNEY_ICON_COLOR} />
        </JourneyRoundFace>
      </Pressable>
      <TypewriterMessagePopup
        visible={open}
        onClose={() => setOpen(false)}
        title={MESSAGE_TITLE}
        paragraphs={MESSAGE_PARAGRAPHS}
      />
    </>
  );
}

const makeStyles = (_palette: Palette) =>
  StyleSheet.create({
    button: { position: 'absolute', width: SIZE, height: SIZE },
    // As Start Journey pressed: a little down, a little dimmer.
    pressed: { transform: [{ translateY: 1 }], opacity: 0.85 },
  });
