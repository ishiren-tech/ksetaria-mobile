import { BlurTargetView, BlurView } from 'expo-blur';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';

import { PORTAL_DIVE_MS, PORTAL_GROW_MS, useJourney, type PortalPhase } from '@/lib/journey';

import { SkyBackdrop } from './SkyBackdrop';

/*
 * The sky behind every auth screen, shared by them rather than drawn by each,
 * so it never changes when the screen does: going from Start to sign-in, the
 * sky stays where it is, frosted glass comes down over it, and only the screens'
 * own content fades.
 *
 * It also plays the portal on sign-in, after ksetaria-web's sky gate
 * (styles/sky-gate-background.css .is-zooming / .is-diving): the scene draws
 * a little closer while the credentials are checked, then rushes into the
 * ring, the frost lifting so the dive is into the clear portal, and PortalFlash
 * whites the screen out as the app takes over.
 */

/**
 * How strongly the glass blurs the night sky (1–100), and the shade it lays
 * over it on sign-in and sign-up: just enough that the form reads, with the
 * portal still glowing through.
 */
const FROST_INTENSITY = 30;
const FROST_WASH = 'rgba(0, 0, 0, 0.45)';
/** Matches the screens' fade in the (auth) layout, so frost and form move together. */
export const AUTH_FADE_MS = 500;

/** The ring's centre: the scene grows and dives from here. */
const RING_ORIGIN = '50% 40%';
const ZOOM_SCALE = 1.12;
const DIVE_SCALE = 3.4;

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

/**
 * Whether the portal has dived since this backdrop mounted. Once it has, the
 * app is taking over: nothing eases back, and the frost stays lifted.
 */
function useHasDived(portal: PortalPhase) {
  const [dived, setDived] = useState(false);
  if (portal === 'diving' && !dived) setDived(true);
  return dived;
}

export function AuthBackdrop({ frosted }: { frosted: boolean }) {
  const { portal } = useJourney();
  const hasDived = useHasDived(portal);
  // Android blurs only what sits inside a BlurTargetView it is pointed at.
  const skyRef = useRef<ComponentRef<typeof View>>(null);
  const showFrost = frosted && !hasDived;
  const frost = useSharedValue(showFrost ? 1 : 0);
  const scale = useSharedValue(1);

  useEffect(() => {
    frost.value = withTiming(showFrost ? 1 : 0, {
      duration: AUTH_FADE_MS,
      easing: Easing.inOut(Easing.cubic),
    });
  }, [showFrost, frost]);

  useEffect(() => {
    if (portal === 'zooming') {
      scale.value = withTiming(ZOOM_SCALE, {
        duration: PORTAL_GROW_MS,
        easing: Easing.bezier(0.33, 0, 0.2, 1),
      });
    } else if (portal === 'diving') {
      scale.value = withTiming(DIVE_SCALE, {
        duration: PORTAL_DIVE_MS,
        easing: Easing.bezier(0.55, 0, 0.85, 0.35),
      });
    } else if (!hasDived) {
      // The sign-in failed: back to the small portal in its sky.
      scale.value = withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) });
    }
  }, [portal, hasDived, scale]);

  const blurProps = useAnimatedProps(() => ({ intensity: frost.value * FROST_INTENSITY }));
  const washStyle = useAnimatedStyle(() => ({ opacity: frost.value }));
  const sceneStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <BlurTargetView ref={skyRef} style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.scene, sceneStyle]}>
          <SkyBackdrop />
        </Animated.View>
      </BlurTargetView>
      <AnimatedBlurView
        style={StyleSheet.absoluteFill}
        animatedProps={blurProps}
        tint="dark"
        blurTarget={skyRef}
        blurMethod="dimezisBlurViewSdk31Plus"
      />
      <Animated.View style={[StyleSheet.absoluteFill, styles.wash, washStyle]} />
    </View>
  );
}

/**
 * The light the dive ends in, over everything on the auth screens. It comes in
 * over the last 80% of the dive and stays, so the app takes over from white.
 */
export function PortalFlash() {
  const { portal } = useJourney();
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (portal === 'diving') {
      opacity.value = withDelay(
        PORTAL_DIVE_MS * 0.2,
        withTiming(1, { duration: PORTAL_DIVE_MS * 0.8, easing: Easing.in(Easing.ease) })
      );
    }
  }, [portal, opacity]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.flash, style]} />
  );
}

const styles = StyleSheet.create({
  scene: { transformOrigin: RING_ORIGIN },
  wash: { backgroundColor: FROST_WASH },
  flash: {
    experimental_backgroundImage:
      'radial-gradient(circle at 50% 40%, #ffffff 0%, #f3f8ff 60%, #e3eeff 100%)',
  },
});
