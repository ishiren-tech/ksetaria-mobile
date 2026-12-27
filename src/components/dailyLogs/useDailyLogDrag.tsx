import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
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
import { dailyLogEntries, dropOnEntry, type DailyLogDrop } from '@/lib/dailyLogs';
import type { DailyLog } from '@/lib/types';
import { useThemedStyles } from '@/lib/themeContext';
import type { Palette } from '@/theme';

/*
 * Putting daily logs in order, and moving them to another date, by dragging.
 * After ksetaria-web's useDailyLogRowDateDrag, which only changes the date:
 *  - hold a log for a moment and it lifts: a copy follows the finger and the
 *    log itself is hidden where it was. Moving before then scrolls the list
 *    instead, as moving before the long press cancels the drag on the web;
 *  - the logs and headings it passes slide out of the way, leaving a gap
 *    where it will go, and another date's logs light up. Holding near the
 *    list's top or bottom edge scrolls it, to reach logs off screen;
 *  - letting go puts the log in the gap; away from the list it goes back. The
 *    tap that ends a drag does not open the log.
 */

/** ksetaria-web/src/data/dailyLogTable.js DAILY_LOG_ROW_DATE_DRAG_LONG_PRESS_MS */
const LONG_PRESS_MS = 450;
/** Within this of the list's top or bottom, the list scrolls under the finger. */
const AUTO_SCROLL_EDGE = 72;
/** Points per frame at the very edge; slower further in. */
const AUTO_SCROLL_MAX_SPEED = 14;
/** The list's space between two logs (its contentContainerStyle's gap). */
export const DAILY_LOG_GAP = 8;
/** A finger this far from any log or heading, as below a short list, is on none. */
const REACH = 40;
/** How long the logs take to slide out of the way. */
const SLIDE_MS = 160;
/** A press that ends this soon after a drag belongs to the drag. */
const PRESS_AFTER_DRAG_MS = 400;

type ViewNode = ComponentRef<typeof View>;
type ListNode = SectionList<DailyLog, { key: string; title: string }>;
/** A log, or without one the heading of a date. */
type Target = { node: ViewNode; date: string; id?: string };
type Frame = { left: number; top: number; width: number; height: number };
type Drop = DailyLogDrop & { to: number };
type Session = { log: DailyLog; fingerY: number; drop: Drop | null };

export type DailyLogDrag = ReturnType<typeof useDailyLogDrag>;

export function useDailyLogDrag({
  enabled,
  rows,
  onDrop,
}: {
  /** Off for deleted logs, which are read only, and while a move is saving. */
  enabled: boolean;
  /** The logs as listed, top to bottom. */
  rows: DailyLog[];
  onDrop: (log: DailyLog, drop: DailyLogDrop) => void;
}) {
  const areaRef = useRef<ViewNode | null>(null);
  const listRef = useRef<ListNode | null>(null);
  const targets = useRef(new Map<string, Target>());
  const scroll = useRef({ offset: 0, content: 0, viewport: 0 });
  const session = useRef<Session | null>(null);
  const lastDragEnd = useRef(0);
  const onDropRef = useRef(onDrop);
  const entries = useMemo(() => dailyLogEntries(rows), [rows]);
  const entriesRef = useRef(entries);
  useEffect(() => {
    onDropRef.current = onDrop;
    entriesRef.current = entries;
  });

  const [dragging, setDragging] = useState<{
    log: DailyLog;
    frame: Frame;
  } | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  // Where the finger was when the log lifted, and where it is now.
  const startY = useSharedValue(0);
  const fingerY = useSharedValue(0);

  /** Every heading and log on screen, by key, with the date it stands for. */
  const register = useCallback(
    (key: string, date: string, id?: string) => (node: ViewNode | null) => {
      if (!node) return;
      targets.current.set(key, { node, date, id });
      return () => {
        if (targets.current.get(key)?.node === node) targets.current.delete(key);
      };
    },
    []
  );

  /**
   * Where the log would go if let go now; null when that is no move. Measured
   * where the logs are laid out, not where they have slid to.
   */
  const dropAt = useCallback((log: DailyLog, y: number): Drop | null => {
    const area = areaRef.current?.getBoundingClientRect();
    if (!area || y < area.top || y > area.bottom) return null;
    let nearest: { target: Target; distance: number } | null = null;
    for (const target of targets.current.values()) {
      const rect = target.node.getBoundingClientRect();
      const distance = Math.max(rect.top - y, y - rect.bottom, 0);
      if (distance < (nearest?.distance ?? REACH)) nearest = { target, distance };
    }
    if (!nearest) return null;
    const { date, id = null } = nearest.target;
    const to = entriesRef.current.findIndex((entry) => entry.date === date && entry.id === id);
    return to < 0 ? null : dropOnEntry(entriesRef.current, log.id, to);
  }, []);

  const updateTarget = useCallback(() => {
    const current = session.current;
    if (!current) return;
    const next = dropAt(current.log, current.fingerY);
    if (next?.to !== current.drop?.to) {
      current.drop = next;
      setDrop(next);
    }
  }, [dropAt]);

  const start = useCallback((log: DailyLog, y: number) => {
    const row = targets.current.get(rowKey(log))?.node.getBoundingClientRect();
    const area = areaRef.current?.getBoundingClientRect();
    if (!row || !area || session.current) return;
    session.current = { log, fingerY: y, drop: null };
    setDragging({
      log,
      frame: {
        left: row.left - area.left,
        top: row.top - area.top,
        width: row.width,
        height: row.height,
      },
    });
    setDrop(null);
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
    setDrop(null);
    if (!canceled && current.drop) onDropRef.current(current.log, current.drop);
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

  /** How far a log, or a date's heading, slides to leave the gap. */
  const slideOf = (date: string, id: string | null = null): number => {
    if (!dragging || !drop) return 0;
    const from = entries.findIndex((entry) => entry.id === dragging.log.id);
    const index = entries.findIndex((entry) => entry.date === date && entry.id === id);
    const distance = dragging.frame.height + DAILY_LOG_GAP;
    if (index > from && index <= drop.to) return -distance;
    if (index < from && index >= drop.to) return distance;
    return 0;
  };

  return {
    enabled,
    slideOf,
    dragging,
    draggingId: dragging?.log.id ?? null,
    drop,
    /** The date it would move to, when not its own. */
    dropDate: drop && drop.date !== dragging?.log.date ? drop.date : null,
    startY,
    fingerY,
    start,
    move,
    end,
    isDragPress,
    registerRow: (log: DailyLog) => register(rowKey(log), log.date, log.id),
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

/** Slides a log or heading aside during a drag. Goes inside the view the drag measures. */
export function DailyLogSlide({
  drag,
  by,
  children,
}: {
  drag: DailyLogDrag;
  by: number;
  children: ReactNode;
}) {
  return (
    <Animated.View
      style={{
        transform: [{ translateY: by }],
        transitionProperty: 'transform',
        // At once when the drag ends: the list itself is then in that order.
        transitionDuration: drag.dragging ? SLIDE_MS : 0,
      }}>
      {children}
    </Animated.View>
  );
}

/** A log in the list that can be held and dragged. */
export function DraggableDailyLogRow({
  log,
  index,
  drag,
  onPress,
  swipe,
}: {
  log: DailyLog;
  index: number;
  drag: DailyLogDrag;
  onPress?: () => void;
  /** Its swipe-left actions (status, Edit, Duplicate, Delete); none for deleted logs. */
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
      <DailyLogSlide drag={drag} by={drag.slideOf(log.date, log.id)}>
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
      </DailyLogSlide>
    </View>
  );
}

/** The lifted copy of the log being dragged, following the finger over the list. */
export function DailyLogDragGhost({ drag }: { drag: DailyLogDrag }) {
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
