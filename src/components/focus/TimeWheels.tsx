import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Text } from '@/components/ui';
import { selectionHaptic } from '@/lib/haptics';
import { useThemedStyles } from '@/lib/themeContext';
import { fonts, type Palette } from '@/theme';

/*
 * Hours, minutes and seconds on three wheels, as the iPhone's Clock timer
 * picks them: a grey band across the middle holds the choice, each wheel's
 * unit sits fixed in the band beside its number, and the numbers above and
 * below tilt away and fade as if round a drum. Each number that passes
 * through the band ticks, as the iPhone's wheels do.
 */

const ITEM = 34;
const VISIBLE = 5;
const HEIGHT = ITEM * VISIBLE;
const NUMBER_WIDTH = 34;

export function TimeWheels({
  hours,
  minutes,
  seconds,
  maxHours,
  onHours,
  onMinutes,
  onSeconds,
}: {
  hours: number;
  minutes: number;
  seconds: number;
  maxHours: number;
  onHours: (hours: number) => void;
  onMinutes: (minutes: number) => void;
  onSeconds: (seconds: number) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.wheels}>
      <View style={styles.band} pointerEvents="none" />
      <Wheel label="hours" count={maxHours + 1} value={hours} onChange={onHours} />
      <Wheel label="min" count={60} value={minutes} onChange={onMinutes} />
      <Wheel label="sec" count={60} value={seconds} onChange={onSeconds} />
    </View>
  );
}

function Wheel({
  label,
  count,
  value,
  onChange,
}: {
  label: string;
  count: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollY = useSharedValue(value * ITEM);
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  }, [value, onChange]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => scrollY.set(event.contentOffset.y),
  });

  // Set from outside (back to 0 when a session ends): roll there, passing the
  // numbers on the way without choosing them. A finger takes over at once.
  const steering = useRef<number | null>(null);
  useEffect(() => {
    const showing = Math.round(scrollY.get() / ITEM);
    if (showing === value) return;
    steering.current = value;
    scrollRef.current?.scrollTo({ y: value * ITEM, animated: true });
  }, [value, scrollY, scrollRef]);

  // The number in the band is the choice, from the moment it gets there.
  const pick = (index: number) => {
    if (steering.current !== null) {
      if (index === steering.current) steering.current = null;
      return;
    }
    if (index === latest.current.value) return;
    selectionHaptic();
    latest.current.onChange(index);
  };
  useAnimatedReaction(
    () => Math.min(count - 1, Math.max(0, Math.round(scrollY.get() / ITEM))),
    (now, before) => {
      if (before !== null && now !== before) scheduleOnRN(pick, now);
    }
  );

  return (
    <View style={styles.wheel}>
      <Animated.ScrollView
        ref={scrollRef}
        onScroll={onScroll}
        scrollEventThrottle={16}
        snapToInterval={ITEM}
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        // Opened inside a Modal, iOS ignores contentOffset: it is set once laid out.
        onLayout={() => scrollRef.current?.scrollTo({ y: value * ITEM, animated: false })}
        onScrollBeginDrag={() => {
          steering.current = null;
        }}
        contentContainerStyle={styles.wheelContent}
        accessibilityRole="adjustable"
        accessibilityLabel={`${value} ${label}`}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          const next =
            event.nativeEvent.actionName === 'increment'
              ? Math.min(count - 1, value + 1)
              : Math.max(0, value - 1);
          scrollRef.current?.scrollTo({ y: next * ITEM, animated: true });
        }}>
        {Array.from({ length: count }, (_, index) => (
          <WheelItem key={index} index={index} scrollY={scrollY} />
        ))}
      </Animated.ScrollView>
      <Text style={styles.unit} pointerEvents="none">
        {label}
      </Text>
    </View>
  );
}

function WheelItem({ index, scrollY }: { index: number; scrollY: SharedValue<number> }) {
  const styles = useThemedStyles(makeStyles);
  const style = useAnimatedStyle(() => {
    const away = (index * ITEM - scrollY.get()) / ITEM;
    const distance = Math.abs(away);
    return {
      opacity: interpolate(distance, [0, 1, 2, 3], [1, 0.5, 0.22, 0], 'clamp'),
      transform: [
        { perspective: 500 },
        { rotateX: `${Math.max(-70, Math.min(70, -away * 24))}deg` },
        { scale: interpolate(distance, [0, 2], [1, 0.9], 'clamp') },
      ],
    };
  });
  return (
    <Animated.View style={[styles.item, style]}>
      <Text style={styles.number}>{index}</Text>
    </Animated.View>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    wheels: { flexDirection: 'row', height: HEIGHT },
    // iOS's selection band: a rounded grey bar across all three wheels.
    band: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: (HEIGHT - ITEM) / 2,
      height: ITEM,
      borderRadius: 9,
      backgroundColor: light ? 'rgba(120, 120, 128, 0.14)' : 'rgba(120, 120, 128, 0.26)',
    },
    wheel: { flex: 1, height: HEIGHT },
    wheelContent: { paddingVertical: (HEIGHT - ITEM) / 2 },
    item: { height: ITEM, justifyContent: 'center', paddingLeft: 14 },
    number: {
      width: NUMBER_WIDTH,
      textAlign: 'right',
      fontFamily: fonts.medium,
      fontSize: 21,
      fontVariant: ['tabular-nums'],
      color: palette.text,
    },
    // Fixed in the band, just after the number.
    unit: {
      position: 'absolute',
      top: (HEIGHT - ITEM) / 2,
      left: 14 + NUMBER_WIDTH + 7,
      height: ITEM,
      lineHeight: ITEM,
      fontFamily: fonts.semibold,
      fontSize: 15,
      color: palette.text,
    },
  });
};
