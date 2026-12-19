import { Blur, Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import {
  useDerivedValue,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';

import { useUserSettings } from '@/lib/queries';
import { useTheme } from '@/lib/themeContext';

/*
 * The page background: silk, after a "silk background animation" canvas
 * effect, drawn on the GPU here instead of pixel by pixel.
 *
 * Its folds are bands of a sine pattern laid along the screen's diagonal
 * (x + y), bent by a cosine and a gentle sideways ripple, with fine sheen
 * lines riding on top; time slides the folds and the sheen along that
 * diagonal, so the silk flows from the top left to the bottom right. A touch
 * of grain, the reference's vignette and its top and bottom shade finish it.
 *
 * Pure black and grey: grey silk on black (in the light theme, on the light
 * ground), turned a little further than the reference, drawn a little larger
 * and softly blurred.
 *
 * Settings > Appearance > Disable background animation, or Reduce Motion,
 * holds it still.
 */

const SILK = Skia.RuntimeEffect.Make(`
uniform float2 size;
uniform float time;
uniform float turn;
uniform float zoom;
uniform float strength;
uniform float3 ground;
uniform float3 colorA;
uniform float3 colorB;
uniform float3 colorC;

half4 main(float2 p) {
  // Turned further about the middle, then the reference's coordinates (the
  // screen as 0..2 each way), drawn larger by the zoom.
  float2 q = p - size * 0.5;
  q = float2(q.x * cos(turn) - q.y * sin(turn), q.x * sin(turn) + q.y * cos(turn));
  q = q / zoom + size * 0.5;
  float u = q.x / size.x * 2.0;
  float v = q.y / size.y * 2.0;
  float t = time;

  float tx = u;
  float ty = v + 0.03 * sin(8.0 * tx - t);
  float pattern = 0.6 + 0.4 * sin(
    5.0 * (tx + ty + cos(3.0 * tx + 5.0 * ty) + 0.02 * t) +
    0.6 * sin(20.0 * (tx + ty - 0.1 * t))
  );

  // Grain, as the reference's noise, kept faint.
  float grain = fract(sin(dot(floor(p), float2(12.9898, 78.233))) * 43758.5453);
  float intensity = max(0.0, pattern - grain / 15.0 * 0.8);

  // Its colour shades along the diagonal, drifting with the folds.
  float along = 0.5 + 0.5 * sin((u + v) * 1.3 - t * 0.15);
  float3 silk = along < 0.5
    ? mix(colorA, colorB, along * 2.0)
    : mix(colorB, colorC, along * 2.0 - 1.0);

  // Deep in the troughs, bright on the folds, as light on satin.
  float sheen = pow(intensity, 3.2) * strength;
  float3 colour = mix(ground, silk, sheen);

  // The reference's vignette, and its shade at the top and bottom.
  float2 c = p / size - 0.5;
  float vignette = mix(0.9, 0.6, smoothstep(0.0, 0.75, length(c * float2(size.x / size.y, 1.0)) * 1.4));
  float shade = 1.0 - 0.3 * smoothstep(0.35, 0.5, abs(c.y));
  colour = mix(ground, colour, vignette * shade);

  return half4(half3(colour), 1.0);
}
`)!;

/** #rrggbb as the shader's 0-1 RGB. */
function rgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1, 7), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

/** A little slower than the reference's 0.02 a frame at 60 frames a second (1.2). */
const SPEED = 0.75;
/** How much further the folds are turned than the reference's, in degrees. */
const TURN = -22;
/** How much larger the silk is drawn, and how soft. */
const ZOOM = 1.45;
const BLUR = 5;

export function WaveBackground() {
  const { width, height } = useWindowDimensions();
  const settings = useUserSettings();
  const animate = !useReducedMotion() && !settings.data?.disableBgAnimation;
  const palette = useTheme();

  const time = useSharedValue(0);
  useFrameCallback((frame) => {
    time.set(time.get() + ((frame.timeSincePreviousFrame ?? 16) / 1000) * SPEED);
  }, animate);

  const colours = useMemo(
    () => ({
      ground: palette.name === 'dark' ? [0, 0, 0] : rgb(palette.background),
      // Greys, a little lighter and darker, so the folds still shade.
      colorA: rgb('#8e8e93'),
      colorB: rgb('#b4b4b8'),
      colorC: rgb('#6e6e73'),
      strength: palette.name === 'dark' ? 0.4 : 0.28,
    }),
    [palette]
  );
  const uniforms = useDerivedValue(() => ({
    size: [width, height],
    time: time.get(),
    turn: (TURN * Math.PI) / 180,
    zoom: ZOOM,
    ...colours,
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Canvas style={StyleSheet.absoluteFill}>
        <Fill>
          <Shader source={SILK} uniforms={uniforms} />
          <Blur blur={BLUR} mode="clamp" />
        </Fill>
      </Canvas>
    </View>
  );
}
