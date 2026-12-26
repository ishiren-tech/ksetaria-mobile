import { BlurView } from 'expo-blur';
import type { ComponentProps, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pressable } from '@/components/Pressable';
import { Icon } from '@/components/ui';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import type { Palette } from '@/theme';

/*
 * The full-page sheets opened from the drawer (Profile, Adventurer Pass,
 * Settings), after Profile's design: the page slides up over the app and fills
 * the screen, the app frosted behind it; a grey banner fades down from behind
 * the status bar; the page's buttons sit over the banner at the top right.
 */

type IconNames = Pick<ComponentProps<typeof Icon>, 'ios' | 'android'>;

/** How far the banner reaches below the status bar before it has faded out. */
export const PAGE_BANNER_HEIGHT = 136;

export function FullPageModal({
  visible,
  onClose,
  animation = 'slide',
  children,
}: {
  visible: boolean;
  onClose: () => void;
  /** 'none': the page brings itself in (Focus fades in around the familiar's flight). */
  animation?: 'slide' | 'none';
  children: ReactNode;
}) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType={animation}
      statusBarTranslucent
      onRequestClose={onClose}>
      {children}
    </Modal>
  );
}

/** The frosted page, its content, and its buttons over the banner. */
export function FullPageScreen({
  label,
  actions,
  shown,
  backdrop = 'page',
  children,
}: {
  label: string;
  /** Icon buttons at the top right, the close button last. */
  actions: ReactNode;
  /** How far the frost and the buttons have faded in, 0 to 1, when the page fades itself. */
  shown?: SharedValue<number>;
  /** 'chat': the chat's backdrop instead, the app blurred harder under a light veil. */
  backdrop?: 'page' | 'chat';
  children: ReactNode;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const fade = useAnimatedStyle(() => ({ opacity: shown ? shown.value : 1 }));
  return (
    <View style={styles.page}>
      <Animated.View style={[StyleSheet.absoluteFill, fade]} pointerEvents="none">
        <BlurView
          style={StyleSheet.absoluteFill}
          intensity={backdrop === 'chat' ? 50 : 40}
          tint={palette.blurTint}
        />
        <View style={[StyleSheet.absoluteFill, backdrop === 'chat' ? styles.veil : styles.frost]} />
      </Animated.View>
      {/* Edge to edge: the banner runs up behind the status bar, and the page
          scrolls on behind the home indicator (see usePageBottomPadding). */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
        pointerEvents="box-none">
        <View style={styles.flex} accessibilityViewIsModal accessibilityLabel={label}>
          {children}
          <Animated.View style={[styles.actions, { top: insets.top + 12 }, fade]}>
            {actions}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** Padding for a page's scrolling content: `gap` above the home indicator. */
export function usePageBottomPadding(gap: number) {
  return { paddingBottom: gap + useSafeAreaInsets().bottom };
}

/** The grey banner, fading down from behind the status bar; place it first in a header. */
export function PageBanner({ style }: { style?: StyleProp<ViewStyle> }) {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[styles.banner, { height: PAGE_BANNER_HEIGHT + insets.top }, style]}
      pointerEvents="none"
    />
  );
}

/** A page's title over its banner, centred below the buttons. */
export function PageTitleHeader({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.titleHeader, { paddingTop: insets.top + 56 }]}>
      <PageBanner />
      {children}
    </View>
  );
}

export function PageHeaderIcon({
  ios,
  android,
  label,
  onPress,
  disabled,
}: IconNames & { label: string; onPress: () => void; disabled?: boolean }) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.headerIcon, pressed && styles.headerIconPressed]}>
      <Icon
        ios={ios}
        android={android}
        size={18}
        color={light ? 'rgba(15, 23, 42, 0.799)' : 'rgba(241, 245, 249, 0.94)'}
      />
    </Pressable>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    page: { flex: 1 },
    flex: { flex: 1 },
    frost: {
      // Blanc's frosted page: white enough to hold dark text.
      experimental_backgroundImage: light
        ? 'linear-gradient(180deg, rgba(248, 250, 252, 0.7) 0%, rgba(241, 245, 249, 0.78) 55%, rgba(226, 232, 240, 0.86) 100%)'
        : 'linear-gradient(180deg, rgba(30, 33, 48, 0.55) 0%, rgba(18, 20, 30, 0.62) 55%, rgba(10, 11, 18, 0.72) 100%)',
    },
    // The chat's veil (FamiliarChat's dim).
    veil: { backgroundColor: light ? 'rgba(248, 250, 252, 0.55)' : 'rgba(4, 5, 10, 0.35)' },
    actions: { position: 'absolute', right: 12, flexDirection: 'row', gap: 4 },
    headerIcon: {
      width: 34,
      height: 34,
      borderRadius: 8,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerIconPressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
    },
    banner: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      // Blanc's banner (--profile-banner-rgb 100, 116, 139), softer.
      experimental_backgroundImage: light
        ? 'linear-gradient(180deg, rgba(100, 116, 139, 0.55) 0%, rgba(100, 116, 139, 0.36) 38%, rgba(100, 116, 139, 0.14) 70%, rgba(100, 116, 139, 0) 100%)'
        : 'linear-gradient(180deg, rgba(107, 114, 128, 1) 0%, rgba(107, 114, 128, 0.72) 38%, rgba(107, 114, 128, 0.28) 70%, rgba(107, 114, 128, 0) 100%)',
    },
    titleHeader: { alignItems: 'center', paddingHorizontal: 56, paddingBottom: 18 },
  });
};
