import { BlurMask, Canvas, Circle, Path } from '@shopify/react-native-skia';
import { useEffect } from 'react';
import Animated, {
  Easing,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/lib/themeContext';

/*
 * The focus timer's ring. It starts as a plain grey rim; as the time goes,
 * Qurinoa's ice-blue glow flows round it clockwise from twelve o'clock, a
 * brighter spark at its head, until the whole rim glows as the round ends.
 * Each tick eases it along to the next, so it flows rather than steps.
 */

/** Qurinoa's blue: the light at the edge of her body, and its glow. */
export const QURINOA_BLUE = '#8fd6ff';
const QURINOA_BLUE_LIGHT_THEME = '#3aa8f5';
const GLOW = 'rgba(90, 190, 255, 0.95)';
const GLOW_LIGHT_THEME = 'rgba(56, 160, 245, 0.75)';

const clamp = (value: number) => Math.min(1, Math.max(0, value));

export function FocusRing({
  size,
  width,
  progress,
  glow,
}: {
  size: number;
  width: number;
  /** How much of the time has gone, 0 (all grey) to 1 (all glowing). */
  progress: number;
  /** How far the glow spreads. */
  glow: number;
}) {
  const light = useTheme().name === 'light';
  const reduceMotion = useReducedMotion();
  const end = useSharedValue(clamp(progress));
  useEffect(() => {
    end.set(
      withTiming(clamp(progress), { duration: reduceMotion ? 0 : 260, easing: Easing.linear })
    );
  }, [end, progress, reduceMotion]);

  // Room round it for the glow.
  const pad = glow * 2.5;
  const center = size / 2 + pad;
  const radius = (size - width) / 2;
  const circle = `M ${center} ${center - radius} A ${radius} ${radius} 0 1 1 ${center - 0.01} ${center - radius}`;

  // Its round cap would leave a dot at twelve before it has begun.
  const shown = useDerivedValue(() => (end.get() > 0.002 ? 1 : 0));
  // The spark at the glow's head, while it is still on its way round.
  const sparkShown = useDerivedValue(() => (end.get() > 0.002 && end.get() < 0.998 ? 1 : 0));
  const sparkX = useDerivedValue(() => center + radius * Math.sin(end.get() * 2 * Math.PI));
  const sparkY = useDerivedValue(() => center - radius * Math.cos(end.get() * 2 * Math.PI));

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        // Centred on whatever holds it, whatever their sizes.
        position: 'absolute',
        left: '50%',
        top: '50%',
        marginLeft: -(size / 2 + pad),
        marginTop: -(size / 2 + pad),
        width: size + pad * 2,
        height: size + pad * 2,
      }}>
      <Canvas style={{ flex: 1 }}>
        <Path
          path={circle}
          style="stroke"
          strokeWidth={width}
          color={light ? 'rgba(100, 116, 139, 0.28)' : 'rgba(161, 161, 170, 0.32)'}
        />
        <Path
          path={circle}
          style="stroke"
          strokeWidth={width + glow * 0.6}
          strokeCap="round"
          color={light ? GLOW_LIGHT_THEME : GLOW}
          start={0}
          end={end}
          opacity={shown}>
          <BlurMask blur={glow} style="normal" />
        </Path>
        <Path
          path={circle}
          style="stroke"
          strokeWidth={width}
          strokeCap="round"
          color={light ? QURINOA_BLUE_LIGHT_THEME : QURINOA_BLUE}
          start={0}
          end={end}
          opacity={shown}
        />
        {/* A soft halo with a small bright core. */}
        <Circle cx={sparkX} cy={sparkY} r={width * 1.1} color="#e6f7ff" opacity={sparkShown}>
          <BlurMask blur={glow * 0.7} style="normal" />
        </Circle>
        <Circle cx={sparkX} cy={sparkY} r={width * 0.42} color="#ffffff" opacity={sparkShown} />
      </Canvas>
    </Animated.View>
  );
}
