import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pressable } from '@/components/Pressable';
import { KsetralRiftScene } from '@/components/home/KsetralRiftScene';
import { FAMILIAR_LAUNCHER_OPEN_LABEL } from '@/lib/familiar';
import { useThemedStyles } from '@/lib/themeContext';
import type { Palette } from '@/theme';

import { FamiliarChat } from './FamiliarChat';
import { useFamiliarChat, type SpotRect } from './FamiliarChatProvider';
import { useFamiliarVoiceWake, VoiceWakeProvider } from './FamiliarVoiceWake';

/*
 * The familiar chat's button: the Ksetral Rift itself, small and alive at the
 * bottom centre of every page, held in a small glass ball, where the familiar
 * comes out of when it is tapped: dark night glass in the dark theme, a pale
 * pearl crystal in the light one. (The web's FamiliarLauncher is an orb in the
 * bottom-right corner.)
 * It opens the chat as its own screen (FamiliarChat), as a phone chat opens,
 * rather than the web's small panel. Pro and above, on every page, as on the
 * web.
 */

/** The glass ball the rift floats inside; also where a tap counts. */
const BALL_SIZE = 60;
/** The rift's canvas, a little smaller than the ball so its ring floats inside the glass. */
const RIFT_SIZE = 56;
/** Enough to read as the rift at this size, light enough for a button on every page. */
const RIFT_PARTICLES = 1500;

export function FamiliarLauncher() {
  const [open, setOpen] = useState(false);
  // Where she stood on Home when the chat opened, for her to come forward from.
  const [from, setFrom] = useState<SpotRect | null>(null);
  const { measureHomeSpot } = useFamiliarChat();

  // Called by name, she answers with her own line rather than her usual greeting.
  const [greeting, setGreeting] = useState<string | null>(null);
  async function openChat(line: string | null = null) {
    setGreeting(line);
    setFrom(await measureHomeSpot());
    setOpen(true);
  }
  // "Hey Qurinoa" opens the chat too, from any page.
  const voiceWake = useFamiliarVoiceWake({ openChat: (line) => void openChat(line) });

  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(makeStyles);

  return (
    <>
      <Pressable
        onPress={() => void openChat()}
        accessibilityRole="button"
        accessibilityLabel={FAMILIAR_LAUNCHER_OPEN_LABEL}
        style={({ pressed }) => [
          styles.button,
          { bottom: Math.max(insets.bottom, 12) + 8 },
          pressed && styles.pressed,
        ]}>
        {/* The ball: tinted glass that holds the rift, its glow kept inside. */}
        <View style={styles.ball}>
          <KsetralRiftScene particles={RIFT_PARTICLES} style={styles.rift} />
          {/* Darker towards the edge, so it reads as a sphere rather than a disc. */}
          <View style={[StyleSheet.absoluteFill, styles.shade]} pointerEvents="none" />
          {/* The rift's light caught in the bottom of the glass. */}
          <View style={styles.bounce} pointerEvents="none" />
          {/* The window's reflection, top left, and a small sharp glint in it. */}
          <View style={styles.highlight} pointerEvents="none" />
          <View style={styles.glint} pointerEvents="none" />
          <View style={[StyleSheet.absoluteFill, styles.rim]} pointerEvents="none" />
        </View>
      </Pressable>

      <VoiceWakeProvider value={voiceWake}>
        <FamiliarChat
          visible={open}
          from={from}
          greeting={greeting}
          onClose={() => setOpen(false)}
        />
      </VoiceWakeProvider>
    </>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    // Centred along the bottom, its shadow and glow outside the clipped ball.
    button: {
      position: 'absolute',
      left: '50%',
      marginLeft: -BALL_SIZE / 2,
      width: BALL_SIZE,
      height: BALL_SIZE,
      borderRadius: BALL_SIZE / 2,
      boxShadow: light
        ? '0 6px 14px rgba(71, 85, 105, 0.22), 0 0 18px rgba(167, 139, 250, 0.45)'
        : '0 6px 16px rgba(0, 0, 0, 0.5), 0 0 18px rgba(139, 92, 246, 0.35)',
    },
    pressed: { transform: [{ scale: 0.92 }], opacity: 0.85 },
    ball: {
      width: BALL_SIZE,
      height: BALL_SIZE,
      borderRadius: BALL_SIZE / 2,
      overflow: 'hidden',
      // Dark: night behind clear glass. Light: a pearl, milky white lit from the top left
      // and deepening to lavender at the edge, for the light rift's deep tints to sit in.
      backgroundColor: light ? '#eef0fb' : '#0b0c14',
      experimental_backgroundImage: light
        ? 'radial-gradient(circle at 38% 32%, #ffffff 0%, #f3f1ff 38%, #ddd6fe 78%, #c4b5fd 100%)'
        : 'radial-gradient(circle at 50% 45%, rgba(10, 12, 28, 0.35) 0%, rgba(17, 19, 42, 0.6) 70%, rgba(30, 27, 75, 0.75) 100%)',
    },
    rift: {
      position: 'absolute',
      top: (BALL_SIZE - RIFT_SIZE) / 2,
      left: (BALL_SIZE - RIFT_SIZE) / 2,
      width: RIFT_SIZE,
      height: RIFT_SIZE,
    },
    // Deeper towards the edge, so it reads as a sphere rather than a disc.
    shade: {
      borderRadius: BALL_SIZE / 2,
      experimental_backgroundImage: light
        ? 'radial-gradient(circle at 45% 40%, rgba(139, 92, 246, 0) 58%, rgba(139, 92, 246, 0.18) 86%, rgba(109, 40, 217, 0.35) 100%)'
        : 'radial-gradient(circle at 45% 40%, rgba(0, 0, 0, 0) 55%, rgba(2, 4, 16, 0.35) 85%, rgba(2, 4, 16, 0.6) 100%)',
    },
    bounce: {
      position: 'absolute',
      left: BALL_SIZE * 0.18,
      right: BALL_SIZE * 0.18,
      bottom: 2,
      height: BALL_SIZE * 0.3,
      borderRadius: BALL_SIZE,
      experimental_backgroundImage: light
        ? 'radial-gradient(ellipse at 50% 100%, rgba(236, 72, 153, 0.35) 0%, rgba(139, 92, 246, 0.2) 50%, rgba(139, 92, 246, 0) 75%)'
        : 'radial-gradient(ellipse at 50% 100%, rgba(125, 211, 252, 0.45) 0%, rgba(168, 85, 247, 0.18) 50%, rgba(168, 85, 247, 0) 75%)',
    },
    highlight: {
      position: 'absolute',
      top: BALL_SIZE * 0.07,
      left: BALL_SIZE * 0.16,
      width: BALL_SIZE * 0.5,
      height: BALL_SIZE * 0.3,
      borderRadius: BALL_SIZE,
      transform: [{ rotate: '-28deg' }],
      experimental_backgroundImage: light
        ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(255, 255, 255, 0.35) 65%, rgba(255, 255, 255, 0) 100%)'
        : 'linear-gradient(180deg, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0.12) 65%, rgba(255, 255, 255, 0) 100%)',
    },
    glint: {
      position: 'absolute',
      top: BALL_SIZE * 0.14,
      left: BALL_SIZE * 0.24,
      width: 5,
      height: 5,
      borderRadius: 2.5,
      backgroundColor: 'rgba(255, 255, 255, 0.9)',
      boxShadow: '0 0 4px rgba(255, 255, 255, 0.8)',
    },
    rim: {
      borderRadius: BALL_SIZE / 2,
      borderWidth: 1,
      borderColor: light ? 'rgba(255, 255, 255, 0.95)' : 'rgba(255, 255, 255, 0.28)',
      boxShadow: light
        ? 'inset 0 1px 2px rgba(255, 255, 255, 0.9), inset 0 -3px 6px rgba(139, 92, 246, 0.3)'
        : 'inset 0 1px 1px rgba(255, 255, 255, 0.3), inset 0 -2px 4px rgba(56, 189, 248, 0.25)',
    },
  });
};
