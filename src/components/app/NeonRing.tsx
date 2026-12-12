import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';

/*
 * ksetaria-web's .neon-ring (styles/shared/neon-ring.css): a two-colour border,
 * sky to violet, whose light runs round the edge. React Native has no conic
 * gradients or masks, so a two-colour gradient is turned behind a clipped
 * edge, and the content sits on an opaque face over it. The web's blurred copy
 * (the glow) is a coloured shadow.
 */

const spin = css.keyframes({
  from: { transform: [{ rotate: '0deg' }] },
  to: { transform: [{ rotate: '360deg' }] },
});

export function NeonRing({
  radius,
  face,
  width = 2,
  speed = '5s',
  glow = true,
  size = 900,
  style,
  children,
}: {
  radius: number;
  /** The colour under the content: the ring shows only where the face doesn't cover. */
  face: string;
  width?: number;
  speed?: string;
  glow?: boolean;
  /** Big enough to cover the ring's diagonal while it turns. */
  size?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <View style={[{ borderRadius: radius }, glow && styles.glow, style]}>
      <View style={{ borderRadius: radius, overflow: 'hidden', padding: width }}>
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: size,
            height: size,
            marginLeft: -size / 2,
            marginTop: -size / 2,
            experimental_backgroundImage:
              'linear-gradient(90deg, #38bdf8 0%, #38bdf8 38%, #a855f7 62%, #a855f7 100%)',
            transform: [{ rotate: '210deg' }],
            ...(reduceMotion
              ? null
              : {
                  animationName: spin,
                  animationDuration: speed,
                  animationIterationCount: 'infinite',
                  animationTimingFunction: 'linear',
                }),
          }}
        />
        <View style={{ borderRadius: radius - width, backgroundColor: face, overflow: 'hidden' }}>
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  glow: { boxShadow: '0 0 9px rgba(139, 92, 246, 0.55)' },
});
