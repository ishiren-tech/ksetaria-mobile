import { BlurView } from 'expo-blur';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { css, cubicBezier, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from '@/components/ui';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import { fonts, type Palette } from '@/theme';

import { useAppShell } from './AppShell';

/*
 * One signed-in page, after ksetaria-web's ShellPage + Navbar at mobile width
 * (styles/shared/mobile.css .app-page-header): a glass header across the top
 * with the menu button on the left and the page's own controls beside it,
 * then the page body. The web's mobile header carries no title; the drawer
 * says where you are.
 *
 * The header slides down into place as a page opens. Its frosted glass has no
 * hard bottom edge: below it, thinner and thinner layers of blur and tint
 * dissolve into the page, so what scrolls up under it fades into the glass.
 */

const slideDown = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: -48 }] },
  '100%': { opacity: 1, transform: [{ translateY: 0 }] },
});
const SLIDE_EASING = cubicBezier(0.22, 1, 0.36, 1);

/** The fade under the header: a band of blur at each step, each fainter. */
const FADE_BANDS = [14, 9, 5, 2];
const FADE_BAND_HEIGHT = 8;

export function AppPage({
  title,
  headerControls,
  headerBelow,
  variant = 'default',
  stacked = false,
  children,
}: {
  /**
   * The web's stacked phone header without filter rows: the controls still
   * take the right half of the first row (Notes' search and +).
   */
  stacked?: boolean;
  /**
   * 'dashboard': Home on a phone. The whole page sits on one sheet of glass
   * and the header has none of its own (mobile.css .app-page-shell:has(
   * .home-dashboard-card)).
   */
  variant?: 'default' | 'dashboard';
  /** Read out for accessibility, as the web labels its header. */
  title: string;
  /** Search and add buttons, on the first row's right. */
  headerControls?: ReactNode;
  /**
   * Filter rows under the first row: the web's "stacked" phone header. With
   * them, the first row's controls take its right half, as the web's grid
   * gives the menu button two of four columns and the search cluster two.
   */
  headerBelow?: ReactNode;
  children: ReactNode;
}) {
  const { openMenu } = useAppShell();
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const glassHeader = variant === 'default';

  return (
    <View style={styles.page}>
      {variant === 'dashboard' ? (
        <>
          <BlurView style={StyleSheet.absoluteFill} intensity={20} tint={palette.blurTint} />
          <View style={[StyleSheet.absoluteFill, styles.dashboardGlass]} />
        </>
      ) : null}
      <Animated.View
        style={[
          styles.header,
          { paddingTop: insets.top + 12 },
          glassHeader &&
            !reduceMotion && {
              animationName: slideDown,
              animationDuration: '520ms',
              animationTimingFunction: SLIDE_EASING,
              animationFillMode: 'both',
            },
        ]}
        accessibilityLabel={title}>
        {glassHeader ? (
          <>
            <BlurView style={StyleSheet.absoluteFill} intensity={20} tint={palette.blurTint} />
            <View style={[StyleSheet.absoluteFill, styles.headerGlass]} />
            {/* The glass dissolving into the page below it. */}
            <View style={styles.fade} pointerEvents="none">
              {FADE_BANDS.map((intensity) => (
                <BlurView
                  key={intensity}
                  style={styles.fadeBand}
                  intensity={intensity}
                  tint={palette.blurTint}
                />
              ))}
              <View style={[StyleSheet.absoluteFill, styles.fadeTint]} />
            </View>
          </>
        ) : null}
        <View style={styles.firstRow}>
          <Pressable
            onPress={openMenu}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Open sidebar menu"
            style={({ pressed }) => [styles.menuButton, pressed && styles.menuPressed]}>
            <Text style={styles.menuGlyph}>☰</Text>
          </Pressable>
          <View style={[styles.controls, headerBelow || stacked ? styles.controlsHalf : null]}>
            {headerControls}
          </View>
        </View>
        {headerBelow ? <View style={styles.below}>{headerBelow}</View> : null}
      </Animated.View>
      <View style={styles.body}>{children}</View>
    </View>
  );
}

/** The gap between the two columns of the pages' filter rows (headerBelow). */
const FILTER_GAP = 6;

const makeStyles = (colors: Palette) =>
  StyleSheet.create({
    page: { flex: 1 },
    header: {
      gap: 9,
      minHeight: 56,
      paddingHorizontal: 18,
      paddingBottom: 12,
      // Over the page, so its fade can lie across the top of it.
      zIndex: 1,
    },
    headerGlass: { backgroundColor: colors.surfaceGlass },
    // Home's one sheet: Blanc washes it slate (.home-dashboard-card).
    dashboardGlass: {
      backgroundColor: colors.name === 'light' ? 'rgba(148, 163, 184, 0.32)' : colors.surfaceGlass,
    },
    // Hung just below the header's bottom edge.
    fade: {
      position: 'absolute',
      bottom: -FADE_BANDS.length * FADE_BAND_HEIGHT,
      left: 0,
      right: 0,
      height: FADE_BANDS.length * FADE_BAND_HEIGHT,
    },
    fadeBand: { height: FADE_BAND_HEIGHT },
    // The header's tint, thinning out to nothing.
    fadeTint: {
      experimental_backgroundImage:
        colors.name === 'light'
          ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.6) 0%, rgba(255, 255, 255, 0) 100%)'
          : 'linear-gradient(180deg, rgba(0, 0, 0, 0.42) 0%, rgba(0, 0, 0, 0) 100%)',
    },
    firstRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    // As large as the header's other icon buttons (HeaderIconButton is 40pt).
    // The glyph sits on the page's left edge; the button keeps its 40pt to tap.
    menuButton: { width: 40, height: 40, alignItems: 'flex-start', justifyContent: 'center' },
    menuPressed: { opacity: 0.7 },
    menuGlyph: { fontFamily: fonts.regular, fontSize: 26, lineHeight: 30, color: colors.text },
    controls: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 8,
      minHeight: 32,
    },
    // The right half, starting where the filter row's second column does (its
    // two columns split by a 6pt gap), so the search box lines up with the year.
    controlsHalf: { flex: 0, width: '50%', marginLeft: 'auto', paddingLeft: FILTER_GAP / 2 },
    below: { gap: 6 },
    body: { flex: 1 },
  });
