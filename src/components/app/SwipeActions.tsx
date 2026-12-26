import { BlurView } from 'expo-blur';
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  type PanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Pressable } from '@/components/Pressable';
import { SelectMenu, type Anchor, type SelectOption } from '@/components/app/HeaderControls';
import { tapHaptic } from '@/lib/haptics';
import { Icon } from '@/components/ui';
import { useTheme } from '@/lib/themeContext';

/*
 * A row that slides left to show its actions behind it, as in iOS Notes,
 * each an icon on frosted glass edged in its colour, as tall as the row:
 *  - drag it left and the actions open up beside it, wider as it goes;
 *    let go past half way, or flick it, and it stays open; else it closes;
 *  - a tap on the open row, a swipe back, or opening another row closes it;
 *  - a tap on an action closes the row, then does the action; one with a menu
 *    (a log's status) opens it first, and closes the row once one is chosen.
 * Another gesture on the row (Daily Logs' hold-to-drag) competes with the
 * swipe: whichever starts first wins.
 * The actions are only built while the row is away from its place: each is
 * a blur, and a list of rows all carrying theirs made every page that shows
 * one slow to open.
 */

export type SwipeAction = {
  key: string;
  label: string;
  ios: ComponentProps<typeof Icon>['ios'];
  android: ComponentProps<typeof Icon>['android'];
  color: string;
  onPress?: () => void;
  /** Opens a menu under the button instead of acting at once. */
  menu?: {
    value: number;
    options: readonly SelectOption<number>[];
    onChange: (value: number) => void;
  };
};

/**
 * The row tools Daily Logs, Reminders, Routines and Notes share: Edit,
 * Duplicate and Delete, each in its own colour.
 */
export function rowToolActions({
  onEdit,
  onDuplicate,
  onDelete,
}: {
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}): SwipeAction[] {
  return [
    {
      key: 'edit',
      label: 'Edit',
      ios: 'pencil',
      android: 'edit',
      color: '#a1a1aa',
      onPress: onEdit,
    },
    {
      key: 'duplicate',
      label: 'Duplicate',
      ios: 'plus.square.on.square',
      android: 'content_copy',
      color: '#38bdf8',
      onPress: onDuplicate,
    },
    {
      key: 'delete',
      label: 'Delete',
      ios: 'trash.fill',
      android: 'delete',
      color: '#f87171',
      onPress: onDelete,
    },
  ];
}

/** Each action's width when the row is fully open. */
const ACTION_WIDTH = 60;
/** Space between the row and its actions. */
const GAP = 8;
/** Just short of critically damped: quick, with no wobble. */
const SPRING = { stiffness: 340, damping: 34, mass: 1 };
/** How far sideways the finger goes before it is a swipe, not a tap. */
const SWIPE_START = 12;
/** A flick faster than this (points per second) opens or closes the row. */
const FLICK = 450;

export function SwipeActions({
  actions,
  open,
  onOpenChange,
  enabled = true,
  competeWith,
  children,
}: {
  actions: SwipeAction[];
  /** Whether it is open; the list keeps one row open at a time. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  enabled?: boolean;
  /** A gesture already on the row, raced against the swipe. */
  competeWith?: PanGesture;
  /** The row. While it is open, its own tap should close it (onOpenChange(false)). */
  children: ReactNode;
}) {
  const width = actions.length * ACTION_WIDTH + GAP;
  const offset = useSharedValue(0);
  const startOffset = useSharedValue(0);
  // Where the row is heading, so a change it made itself isn't sprung twice.
  const target = useSharedValue(0);

  const touchStartX = useRef(0);

  // Closed or opened from outside (another row opened, the list scrolled).
  useEffect(() => {
    const to = open ? -width : 0;
    if (target.get() === to) return;
    target.set(to);
    offset.set(withSpring(to, SPRING));
  }, [open, width, offset, target]);

  // Felt as the swipe opens or closes the row, not when it falls back.
  const settle = (next: boolean) => {
    if (next !== open) tapHaptic();
    onOpenChange(next);
  };
  const swipe = usePanGesture({
    enabled,
    // Sideways only: moving up or down first leaves it to the list's scroll.
    activeOffsetX: [-SWIPE_START, SWIPE_START],
    failOffsetY: [-10, 10],
    onActivate: (event) => {
      'worklet';
      // From where it is, without jumping the slop the finger took to start it.
      const slop = Number.isFinite(event.translationX) ? event.translationX : 0;
      startOffset.set(offset.get() - slop);
    },
    onUpdate: (event) => {
      'worklet';
      const next = startOffset.get() + event.translationX;
      // Past fully open it gives a little, then stops; it never goes right.
      offset.set(next < -width ? -width + (next + width) / 4 : Math.min(next, 0));
    },
    onDeactivate: (event) => {
      'worklet';
      const now = offset.get();
      const shouldOpen =
        event.velocityX < -FLICK ? true : event.velocityX > FLICK ? false : now < -width / 2;
      const to = shouldOpen ? -width : 0;
      target.set(to);
      // Carrying on at the finger's speed.
      offset.set(withSpring(to, { ...SPRING, velocity: event.velocityX }));
      scheduleOnRN(settle, shouldOpen);
    },
  });
  const composed = useCompetingGestures(swipe, ...(competeWith ? [competeWith] : []));

  const rowStyle = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));

  const [menuAnchor, setMenuAnchor] = useState<Anchor | null>(null);
  const menu = actions.find((action) => action.menu)?.menu;

  function run(action: SwipeAction, anchor: Anchor) {
    if (action.menu) {
      setMenuAnchor(anchor);
      return;
    }
    onOpenChange(false);
    action.onPress?.();
  }

  return (
    <View>
      <ActionTray actions={actions} open={open} offset={offset} width={width} onRun={run} />
      <GestureDetector gesture={composed}>
        <Animated.View
          style={rowStyle}
          // The row's own press must not also fire as a swipe ends: it would
          // close the row just opened. Taking the touch from it cancels it.
          onStartShouldSetResponderCapture={(event) => {
            touchStartX.current = event.nativeEvent.pageX;
            return false;
          }}
          onMoveShouldSetResponderCapture={(event) =>
            enabled && Math.abs(event.nativeEvent.pageX - touchStartX.current) > SWIPE_START
          }>
          {children}
        </Animated.View>
      </GestureDetector>
      {menu ? (
        <SelectMenu
          anchor={menuAnchor}
          value={menu.value}
          options={menu.options}
          onChoose={(value) => {
            setMenuAnchor(null);
            onOpenChange(false);
            if (value !== menu.value) menu.onChange(value);
          }}
          onClose={() => setMenuAnchor(null)}
        />
      ) : null}
    </View>
  );
}

/**
 * The actions behind the row, there only while the row is moved off its
 * place. It watches the row on the UI thread and re-renders by itself, so the
 * row, and the gesture being dragged on it, are never re-rendered for it.
 */
function ActionTray({
  actions,
  open,
  offset,
  width,
  onRun,
}: {
  actions: SwipeAction[];
  open: boolean;
  offset: SharedValue<number>;
  width: number;
  onRun: (action: SwipeAction, anchor: Anchor) => void;
}) {
  const [moved, setMoved] = useState(open);
  useAnimatedReaction(
    () => offset.get() < 0,
    (now, before) => {
      if (now !== before) scheduleOnRN(setMoved, now);
    }
  );
  if (!moved && !open) return null;
  return (
    <View style={[styles.tray, { width: width - GAP }]} pointerEvents={open ? 'auto' : 'none'}>
      {actions.map((action, index) => (
        <ActionButton
          key={action.key}
          action={action}
          index={index}
          count={actions.length}
          offset={offset}
          fullWidth={width}
          onPress={(anchor) => onRun(action, anchor)}
        />
      ))}
    </View>
  );
}

function ActionButton({
  action,
  index,
  count,
  offset,
  fullWidth,
  onPress,
}: {
  action: SwipeAction;
  index: number;
  count: number;
  offset: SharedValue<number>;
  fullWidth: number;
  onPress: (anchor: Anchor) => void;
}) {
  const palette = useTheme();
  const buttonRef = useRef<ComponentRef<typeof View>>(null);
  // Moved, never resized, so nothing is laid out again as the row slides:
  // the actions share the space the row has uncovered, the first one at the
  // row's edge, fanning out to their places as it opens.
  const buttonStyle = useAnimatedStyle(() => {
    const tray = fullWidth - GAP;
    const shown = Math.min(Math.max(-offset.get() - GAP, 0), tray);
    return {
      opacity: interpolate(shown, [0, tray * 0.25], [0, 1], 'clamp'),
      transform: [{ translateX: (tray - shown) * (1 - index / count) }],
    };
  });
  // The icon fades in as the row opens.
  const contentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(-offset.get(), [fullWidth * 0.35, fullWidth * 0.8], [0, 1], 'clamp'),
  }));
  return (
    <Animated.View style={[styles.actionSlot, buttonStyle]}>
      <Pressable
        ref={buttonRef}
        onPress={() =>
          buttonRef.current?.measureInWindow((x, y, width, height) =>
            onPress({ x, y, width, height })
          )
        }
        accessibilityRole="button"
        accessibilityLabel={action.label}
        style={({ pressed }) => [
          styles.action,
          { borderColor: action.color },
          pressed && styles.actionPressed,
        ]}>
        {/* Frosted glass, tinted with the action's colour, edged in it. */}
        <BlurView style={StyleSheet.absoluteFill} intensity={30} tint={palette.blurTint} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: `${action.color}22` }]} />
        <Animated.View style={contentStyle}>
          <Icon ios={action.ios} android={action.android} size={20} color={action.color} />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  tray: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    flexDirection: 'row',
    gap: 6,
    overflow: 'hidden',
  },
  actionSlot: { flex: 1 },
  action: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  actionPressed: { opacity: 0.7 },
});
