import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type SectionList,
} from 'react-native';
import { usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { SwipeActions, type SwipeAction } from '@/components/app/SwipeActions';
import { DailyLogRow } from '@/components/dailyLogs/DailyLogRow';
import type { DailyLog } from '@/lib/types';
import { useThemedStyles } from '@/lib/themeContext';
import type { Palette } from '@/theme';

/*
 * Moving a daily log to another date by dragging it, after ksetaria-web's
 * useDailyLogRowDateDrag:
 *  - hold a log for a moment and it lifts: a copy follows the finger and the
 *    log itself fades where it was. Moving before then scrolls the list
 *    instead, as moving before the long press cancels the drag on the web;
 *  - the date under the finger (its heading or any of its logs) lights up
 *    as the drop target, and holding near the list's top or bottom edge
 *    scrolls it, to reach dates off screen;
 *  - letting go over another date moves the log there; anywhere else puts
 *    it back. The tap that ends a drag does not open the log.
 */

/** ksetaria-web/src/data/dailyLogTable.js DAILY_LOG_ROW_DATE_DRAG_LONG_PRESS_MS */
const LONG_PRESS_MS = 450;
/** Within this of the list's top or bottom, the list scrolls under the finger. */
const AUTO_SCROLL_EDGE = 72;
/** Points per frame at the very edge; slower further in. */
const AUTO_SCROLL_MAX_SPEED = 14;
/** Half the gap between logs, so a finger between two still finds a date. */
const HIT_SLOP = 5;
/** A press that ends this soon after a drag belongs to the drag. */
const PRESS_AFTER_DRAG_MS = 400;

type ViewNode = ComponentRef<typeof View>;
type ListNode = SectionList<DailyLog, { key: string; title: string }>;
type Target = { node: ViewNode; date: string };
type Frame = { left: number; top: number; width: number };
type Session = { log: DailyLog; fingerY: number; date: string | null };

export type DailyLogDateDrag = ReturnType<typeof useDailyLogDateDrag>;

export function useDailyLogDateDrag({
  enabled,
  onDropDate,
}: {
  /** Off for deleted logs, which are read only, and while a move is saving. */
  enabled: boolean;
  onDropDate: (log: DailyLog, date: string) => void;
}) {
  const areaRef = useRef<ViewNode | null>(null);
  const listRef = useRef<ListNode | null>(null);
  const targets = useRef(new Map<string, Target>());
  const scroll = useRef({ offset: 0, content: 0, viewport: 0 });
  const session = useRef<Session | null>(null);
  const lastDragEnd = useRef(0);
  const onDropRef = useRef(onDropDate);
  useEffect(() => {
    onDropRef.current = onDropDate;
  });

  const [dragging, setDragging] = useState<{
    log: DailyLog;
    frame: Frame;
  } | null>(null);
  const [dropDate, setDropDate] = useState<string | null>(null);
  // Where the finger was when the log lifted, and where it is now.
  const startY = useSharedValue(0);
  const fingerY = useSharedValue(0);

  /** Every heading and log on screen, by key, with the date it stands for. */
  const register = useCallback(
    (key: string, date: string) => (node: ViewNode | null) => {
      if (!node) return;
      targets.current.set(key, { node, date });
      return () => {
        if (targets.current.get(key)?.node === node) targets.current.delete(key);
      };
    },
    []
  );

  /** The date under the finger: its heading or one of its logs, in the list. */
  const dateAt = useCallback((y: number): string | null => {
    const area = areaRef.current?.getBoundingClientRect();
    if (!area || y < area.top || y > area.bottom) return null;
    for (const { node, date } of targets.current.values()) {
      const rect = node.getBoundingClientRect();
      if (y >= rect.top - HIT_SLOP && y <= rect.bottom + HIT_SLOP) return date;
    }
    return null;
  }, []);

  const updateTarget = useCallback(() => {
    const current = session.current;
    if (!current) return;
    const date = dateAt(current.fingerY);
    // Its own date is no move at all.
    const next = date && date !== current.log.date ? date : null;
    if (next !== current.date) {
      current.date = next;
      setDropDate(next);
    }
  }, [dateAt]);

  const start = useCallback((log: DailyLog, y: number) => {
    const row = targets.current.get(rowKey(log))?.node.getBoundingClientRect();
    const area = areaRef.current?.getBoundingClientRect();
    if (!row || !area || session.current) return;
    session.current = { log, fingerY: y, date: null };
    setDragging({
      log,
      frame: {
        left: row.left - area.left,
        top: row.top - area.top,
        width: row.width,
      },
    });
    setDropDate(null);
  }, []);

  const move = useCallback(
    (y: number) => {
      if (!session.current) return;
      session.current.fingerY = y;
      updateTarget();
    },
    [updateTarget]
  );

  const end = useCallback((canceled: boolean) => {
    const current = session.current;
    if (!current) return;
    session.current = null;
    lastDragEnd.current = Date.now();
    setDragging(null);
    setDropDate(null);
    if (!canceled && current.date) onDropRef.current(current.log, current.date);
  }, []);

  // While a log is lifted and the finger is near the list's top or bottom,
  // scroll a little every frame, faster the closer it is to the edge.
  const isDragging = dragging != null;
  useEffect(() => {
    if (!isDragging) return;
    let frame = 0;
    const step = () => {
      const current = session.current;
      const area = areaRef.current?.getBoundingClientRect();
      if (current && area) {
        const fromTop = current.fingerY - area.top;
        const fromBottom = area.bottom - current.fingerY;
        const speed =
          fromTop < AUTO_SCROLL_EDGE
            ? -AUTO_SCROLL_MAX_SPEED * (1 - Math.max(fromTop, 0) / AUTO_SCROLL_EDGE)
            : fromBottom < AUTO_SCROLL_EDGE
              ? AUTO_SCROLL_MAX_SPEED * (1 - Math.max(fromBottom, 0) / AUTO_SCROLL_EDGE)
              : 0;
        const { offset, content, viewport } = scroll.current;
        const next = Math.min(Math.max(offset + speed, 0), Math.max(content - viewport, 0));
        if (next !== offset) {
          scroll.current.offset = next;
          listRef.current?.getScrollResponder()?.scrollTo({ y: next, animated: false });
          updateTarget();
        }
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [isDragging, updateTarget]);

  // Leaving the page mid-drag drops nothing.
  useEffect(() => () => end(true), [end]);

  const setArea = useCallback((node: ViewNode | null) => {
    areaRef.current = node;
  }, []);
  const setList = useCallback((node: ListNode | null) => {
    listRef.current = node;
  }, []);

  /** Whether a press is really the end of a drag, not a tap to open. */
  const isDragPress = useCallback(
    () => session.current != null || Date.now() - lastDragEnd.current < PRESS_AFTER_DRAG_MS,
    []
  );

  return {
    enabled,
    dragging,
    draggingId: dragging?.log.id ?? null,
    dropDate,
    startY,
    fingerY,
    start,
    move,
    end,
    isDragPress,
    registerRow: (log: DailyLog) => register(rowKey(log), log.date),
    registerDate: (date: string) => register(`date:${date}`, date),
    /** The list's container, which the lifted copy moves over. */
    attachArea: setArea,
    attachList: setList,
    /** For the SectionList: where it is scrolled to, and no scrolling by hand mid-drag. */
    listProps: {
      scrollEnabled: dragging == null,
      scrollEventThrottle: 16,
      onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
        scroll.current.offset = event.nativeEvent.contentOffset.y;
      },
      onContentSizeChange: (_width: number, height: number) => {
        scroll.current.content = height;
      },
      onLayout: (event: LayoutChangeEvent) => {
        scroll.current.viewport = event.nativeEvent.layout.height;
      },
    },
  };
}

function rowKey(log: DailyLog) {
  return `log:${log.id}`;
}

/** A log in the list that can be held and dragged to another date. */
export function DraggableDailyLogRow({
  log,
  index,
  drag,
  onPress,
  swipe,
}: {
  log: DailyLog;
  index: number;
  drag: DailyLogDateDrag;
  onPress?: () => void;
  /** Its swipe-left actions (Edit, Duplicate, Delete); none for deleted logs. */
  swipe?: {
    actions: SwipeAction[];
    open: boolean;
    onOpenChange: (open: boolean) => void;
  };
}) {
  const { startY, fingerY, move, end } = drag;
  const lift = (y: number) => drag.start(log, y);
  const gesture = usePanGesture({
    enabled: drag.enabled,
    activateAfterLongPress: LONG_PRESS_MS,
    onActivate: (event) => {
      'worklet';
      startY.set(event.absoluteY);
      fingerY.set(event.absoluteY);
      scheduleOnRN(lift, event.absoluteY);
    },
    onUpdate: (event) => {
      'worklet';
      fingerY.set(event.absoluteY);
      scheduleOnRN(move, event.absoluteY);
    },
    onDeactivate: (event) => {
      'worklet';
      scheduleOnRN(end, event.canceled);
    },
  });

  const isDragging = drag.draggingId === log.id;
  const isOpen = swipe?.open ?? false;
  return (
    <View ref={drag.registerRow(log)}>
      <SwipeActions
        actions={swipe?.actions ?? []}
        open={isOpen}
        onOpenChange={swipe?.onOpenChange ?? (() => {})}
        enabled={swipe != null && !drag.dragging}
        competeWith={gesture}>
        <DailyLogRow
          log={log}
          index={index}
          appearance={isDragging ? 'dragging' : drag.dropDate === log.date ? 'target' : undefined}
          onPress={
            // A tap on an open row only closes it, as in Notes.
            isOpen
              ? () => swipe?.onOpenChange(false)
              : onPress && (() => !drag.isDragPress() && onPress())
          }
        />
      </SwipeActions>
    </View>
  );
}

/** The lifted copy of the log being dragged, following the finger over the list. */
export function DailyLogDragGhost({ drag }: { drag: DailyLogDateDrag }) {
  const styles = useThemedStyles(makeStyles);
  const { startY, fingerY } = drag;
  const follow = useAnimatedStyle(() => ({
    transform: [{ translateY: fingerY.get() - startY.get() }, { scale: 1.02 }],
  }));
  if (!drag.dragging) return null;
  const { log, frame } = drag.dragging;
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.ghost, { left: frame.left, top: frame.top, width: frame.width }, follow]}>
      <DailyLogRow log={log} index={0} appearance="ghost" />
    </Animated.View>
  );
}

const makeStyles = (palette: Palette) => {
  return StyleSheet.create({
    ghost: {
      position: 'absolute',
      zIndex: 10,
      borderRadius: 12,
      // The web's elevated drag ghost.
      shadowColor: '#000',
      shadowOpacity: 0.45,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 12 },
      elevation: 12,
    },
  });
};
