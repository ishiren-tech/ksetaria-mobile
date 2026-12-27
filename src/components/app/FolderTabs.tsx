import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Pressable } from '@/components/Pressable';
import { useThemedStyles } from '@/lib/themeContext';
import { fonts, type Palette } from '@/theme';

/*
 * Folder tabs (Settings, Mailbox, Notifications): tabs standing on a line,
 * the open one outlined on its top and sides with the line broken under it,
 * so it opens into its panel below. Switching tabs, the outline and the break
 * in the line slide and stretch over to the new tab; the panel itself is the
 * page's own and does not move with them.
 */

export type FolderTab<T extends string> = { id: T; label: string; badge?: ReactNode };

const SLIDE = { duration: 280, easing: Easing.out(Easing.cubic) };

export function FolderTabs<T extends string>({
  tabs,
  value,
  onChange,
  trailing,
  scrollable = false,
}: {
  tabs: FolderTab<T>[];
  value: T;
  onChange: (id: T) => void;
  /** Sits on the line to the right of the tabs (Mark all read). */
  trailing?: ReactNode;
  /** Scrolls sideways when the tabs are wider than the screen (Settings). */
  scrollable?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReducedMotion();
  const [layouts, setLayouts] = useState<Partial<Record<T, { x: number; width: number }>>>({});
  const active = layouts[value];

  // Where the open tab's outline is: placed at once the first time, slid after.
  const x = useSharedValue(0);
  const width = useSharedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (!active) return;
    if (!placed.current || reduceMotion) {
      placed.current = true;
      x.set(active.x);
      width.set(active.width);
      return;
    }
    x.set(withTiming(active.x, SLIDE));
    width.set(withTiming(active.width, SLIDE));
  }, [active, reduceMotion, x, width]);

  // Wider than the screen, the row brings the open tab to its middle, so the
  // tabs either side of it show too.
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  useEffect(() => {
    if (!active || !viewport || content <= viewport) return;
    const middle = active.x + active.width / 2 - viewport / 2;
    scroller.current?.scrollTo({
      x: Math.min(Math.max(middle, 0), content - viewport),
      animated: !reduceMotion,
    });
  }, [active, viewport, content, reduceMotion]);

  const outline = useAnimatedStyle(() => ({ left: x.get(), width: width.get() }));
  const lineBefore = useAnimatedStyle(() => ({ width: x.get() }));
  const lineAfter = useAnimatedStyle(() => ({ left: x.get() + width.get() }));

  function measure(id: T, event: LayoutChangeEvent) {
    const { x: left, width: size } = event.nativeEvent.layout;
    setLayouts((current) => {
      const known = current[id];
      if (known && known.x === left && known.width === size) return current;
      return { ...current, [id]: { x: left, width: size } };
    });
  }

  const row = (
    <View style={styles.row} accessibilityRole="tablist">
      {/* The line, broken where the open tab stands, and that tab's outline. */}
      <Animated.View style={[styles.line, styles.lineBefore, lineBefore]} pointerEvents="none" />
      <Animated.View style={[styles.line, styles.lineAfter, lineAfter]} pointerEvents="none" />
      <Animated.View
        style={[styles.outline, outline, !active && styles.hidden]}
        pointerEvents="none"
      />

      {tabs.map((tab) => {
        const isActive = tab.id === value;
        return (
          <Pressable
            key={tab.id}
            onPress={() => onChange(tab.id)}
            onLayout={(event) => measure(tab.id, event)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            style={({ pressed }) => [styles.tab, pressed && !isActive && styles.tabPressed]}>
            <Text style={[styles.tabText, isActive && styles.tabTextActive]}>{tab.label}</Text>
            {tab.badge}
          </Pressable>
        );
      })}
      <View style={styles.trailing}>{trailing}</View>
    </View>
  );

  if (!scrollable) return row;
  return (
    <ScrollView
      ref={scroller}
      horizontal
      onLayout={(event) => setViewport(event.nativeEvent.layout.width)}
      onContentSizeChange={(size) => setContent(size)}
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}>
      {row}
    </ScrollView>
  );
}

/** The folder's outline: the tabs' line, the open tab and its panel. */
export const folderLine = (palette: Palette) =>
  palette.name === 'light' ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.18)';

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  const line = folderLine(palette);
  return StyleSheet.create({
    scroll: { flexGrow: 0 },
    scrollContent: { minWidth: '100%' },
    row: { flexGrow: 1, flexDirection: 'row', alignItems: 'stretch' },
    tab: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      paddingVertical: 10,
      paddingHorizontal: 13,
    },
    tabPressed: { opacity: 0.6 },
    tabText: {
      fontFamily: fonts.medium,
      fontSize: 14,
      color: light ? 'rgba(15, 23, 42, 0.55)' : 'rgba(248, 250, 252, 0.55)',
    },
    tabTextActive: { fontFamily: fonts.semibold, color: palette.text },
    trailing: { flex: 1, alignItems: 'flex-end', justifyContent: 'center' },

    line: { position: 'absolute', bottom: 0, height: 1, backgroundColor: line },
    lineBefore: { left: 0 },
    lineAfter: { right: 0 },
    outline: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      borderWidth: 1,
      borderBottomWidth: 0,
      borderColor: line,
      borderTopLeftRadius: 10,
      borderTopRightRadius: 10,
    },
    hidden: { opacity: 0 },
  });
};
