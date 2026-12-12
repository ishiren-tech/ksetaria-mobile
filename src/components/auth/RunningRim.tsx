import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';

/** The rim's two colours: the blue it rests in, and the purple running round it. */
const RIM_BLUE = '#5b86ff';
const RIM_PURPLE = '#a46bff';

/**
 * The purple's stretch of the rim, as shares of the way round: a bright core
 * and fainter, longer layers about it, so it fades into the blue at both ends.
 */
const PURPLE_LAYERS = [
  { length: 0.62, opacity: 0.3 },
  { length: 0.52, opacity: 0.55 },
  { length: 0.42, opacity: 1 },
];

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/**
 * A thin pill-shaped rim, blue with purple running round it, drawn over a
 * button's edge. It fills its parent: give the parent as much padding as the
 * rim is wide, and round the face inside to match.
 */
export function RunningRim({
  duration = 4000,
  strokeWidth = 1.5,
}: {
  /** One full turn round the rim, in ms. */
  duration?: number;
  strokeWidth?: number;
}) {
  const reduceMotion = useReducedMotion();
  const [size, setSize] = useState({ width: 0, height: 0 });
  /** 0 → 1: how far round the rim the purple has run. */
  const run = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion || !size.width) return;
    run.value = withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1);
  }, [run, duration, reduceMotion, size.width]);

  // The stroke runs down the middle of the padding.
  const inset = strokeWidth / 2;
  const width = size.width - strokeWidth;
  const height = size.height - strokeWidth;
  const radius = height / 2;
  const perimeter = 2 * Math.max(0, width - height) + Math.PI * height;
  const rect = {
    x: inset,
    y: inset,
    width,
    height,
    rx: radius,
    ry: radius,
    fill: 'none',
    strokeWidth,
  };

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(event) => {
        const { width: w, height: h } = event.nativeEvent.layout;
        setSize({ width: w, height: h });
      }}>
      {size.width ? (
        <Svg width={size.width} height={size.height}>
          <Rect {...rect} stroke={RIM_BLUE} />
          {PURPLE_LAYERS.map((layer) => (
            <PurpleLayer
              key={layer.length}
              rect={rect}
              run={run}
              perimeter={perimeter}
              length={layer.length}
              opacity={layer.opacity}
            />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

/** One layer of the purple: a dash of the rim, centred where the run has reached. */
function PurpleLayer({
  rect,
  run,
  perimeter,
  length,
  opacity,
}: {
  rect: Record<string, number | string>;
  run: SharedValue<number>;
  perimeter: number;
  length: number;
  opacity: number;
}) {
  const dash = length * perimeter;
  const animatedProps = useAnimatedProps(() => ({
    // The dash starts at -offset along the rim, so this keeps its middle at the run.
    strokeDashoffset: dash / 2 - run.value * perimeter,
  }));
  return (
    <AnimatedRect
      {...rect}
      stroke={RIM_PURPLE}
      strokeOpacity={opacity}
      strokeDasharray={[dash, perimeter - dash]}
      animatedProps={animatedProps}
    />
  );
}
