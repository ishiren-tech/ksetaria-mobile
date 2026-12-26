import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Pressable } from '@/components/Pressable';
import { useAuth, useSignedInUser } from '@/auth/AuthProvider';
import { ProfilePicture } from '@/components/avatar/ProfilePicture';
import { Icon, Text } from '@/components/ui';
import { getRankProgress, getRankTier } from '@/lib/rank';
import { useProfile } from '@/lib/queries';
import { SubscriptionLabel } from '@/lib/types';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import { fonts, type Palette } from '@/theme';

import { FOOTER_NAV_ITEMS, TOP_NAV_ITEMS, type FooterKey, type NavItem } from './nav';

/*
 * The side drawer, after ksetaria-web's SidebarMenu in its Noir theme
 * (styles/shared/sidebar.css, themes/noir/sidebar.css): the profile row on
 * top, the pages, and Adventurer Pass, Settings and Sign Out at the foot.
 */

const ICON_SIZE = 19;
const ITEM_HEIGHT = 42;
const ITEM_GAP = 8;
/** The highlight's glide from one page to the next: quick away, slow to settle, as on the web. */
const GLIDE = { duration: 320, easing: Easing.bezier(0.22, 1, 0.36, 1) };
/** By now the highlight has all but arrived (it spends the rest settling the last point or two). */
const GLIDE_SEEN_MS = 200;

/**
 * One highlight that glides to the selected page, rather than each item
 * switching its own on and off. `glideTo` moves it as an item is pressed; a
 * page reached any other way is followed too.
 */
function useGlidingHighlight(activeIndex: number) {
  const position = useSharedValue(Math.max(activeIndex, 0));
  const target = useRef(activeIndex);

  const glideTo = useCallback(
    (index: number) => {
      // Already on its way: starting again would make it stutter.
      if (index < 0 || index === target.current) return;
      target.current = index;
      position.set(withTiming(index, GLIDE));
    },
    [position]
  );
  useEffect(() => glideTo(activeIndex), [activeIndex, glideTo]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: position.get() * (ITEM_HEIGHT + ITEM_GAP) }],
  }));
  return { glideTo, style };
}

export function SidebarMenu({
  onClose,
  onOpenProfile,
  onOpenCard,
}: {
  onClose: () => void;
  onOpenProfile: () => void;
  onOpenCard: (key: Exclude<FooterKey, 'sign-out'>) => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const pathname = usePathname();
  const { user } = useSignedInUser();
  const { signOut } = useAuth();
  const profile = useProfile().data;
  const activeIndex = TOP_NAV_ITEMS.findIndex((item) => item.href === pathname);
  const highlight = useGlidingHighlight(activeIndex);
  const reduceMotion = useReducedMotion();
  const pendingPage = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(pendingPage.current), []);

  const rank = getRankProgress(profile?.experience ?? 0).rank;
  const nickname = profile?.nickname || profile?.fullname || user.userName;
  const plan = SubscriptionLabel[user.subscription] ?? 'Free';

  function go(item: NavItem, index: number) {
    clearTimeout(pendingPage.current);
    highlight.glideTo(index);
    if (pathname === item.href) {
      onClose();
      return;
    }
    // One thing at a time: building the page holds frames up, so the highlight
    // gets there first, then the page is built while nothing moves, and the
    // sidebar slides shut over it once it is there.
    pendingPage.current = setTimeout(
      () => {
        router.replace(item.href);
        requestAnimationFrame(() => requestAnimationFrame(onClose));
      },
      reduceMotion ? 0 : GLIDE_SEEN_MS
    );
  }

  function pressFooter(key: FooterKey) {
    if (key === 'sign-out') {
      onClose();
      void signOut();
      return;
    }
    onOpenCard(key);
  }

  return (
    <SafeAreaView style={styles.menu} edges={['top', 'bottom', 'left']}>
      <View style={styles.profileRow}>
        <Pressable
          onPress={onOpenProfile}
          accessibilityRole="button"
          accessibilityLabel="View profile"
          style={({ pressed }) => [styles.profileTrigger, pressed && styles.pressed]}>
          <ProfilePicture profile={profile} size={68} style={styles.avatar} />
          <View style={styles.identity}>
            <Text style={styles.nickname} numberOfLines={1}>
              {nickname}
            </Text>
            <Text style={styles.rank}>
              {getRankTier(rank).name} · Rank {rank}
            </Text>
          </View>
        </Pressable>
      </View>

      <ScrollView style={styles.nav} contentContainerStyle={styles.navContent}>
        {activeIndex < 0 ? null : (
          <Animated.View pointerEvents="none" style={[styles.highlight, highlight.style]} />
        )}
        {TOP_NAV_ITEMS.map((item, index) => (
          <MenuItem
            key={item.href}
            label={item.label}
            ios={item.ios}
            android={item.android}
            active={pathname === item.href}
            onPress={() => go(item, index)}
          />
        ))}
      </ScrollView>

      <View style={styles.footer}>
        {FOOTER_NAV_ITEMS.map((item) => (
          <MenuItem
            key={item.key}
            label={item.label}
            ios={item.ios}
            android={item.android}
            badge={item.key === 'pass' ? plan : undefined}
            onPress={() => pressFooter(item.key)}
          />
        ))}
      </View>
    </SafeAreaView>
  );
}

function MenuItem({
  label,
  ios,
  android,
  active = false,
  badge,
  onPress,
}: Pick<NavItem, 'label' | 'ios' | 'android'> & {
  active?: boolean;
  badge?: string;
  onPress: () => void;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const tint = active ? palette.sidebar.activeText : palette.sidebar.textPrimary;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.item, pressed && !active && styles.itemPressed]}>
      <View style={styles.iconSlot}>
        <Icon ios={ios} android={android} size={ICON_SIZE} color={tint} />
      </View>
      <Text style={[styles.itemLabel, { color: tint }]} numberOfLines={1}>
        {label}
      </Text>
      {badge ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const makeStyles = (palette: Palette) => {
  const { sidebar } = palette;
  const colors = palette;
  return StyleSheet.create({
    menu: {
      flex: 1,
      backgroundColor: sidebar.background,
      paddingHorizontal: 18,
      paddingBottom: 12,
    },
    profileRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      height: 68,
      marginTop: 12,
      paddingHorizontal: 11,
    },
    profileTrigger: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 },
    // Fills the 4.25rem profile row, as on the web.
    avatar: { backgroundColor: colors.surfaceStrong },
    identity: { flex: 1, minWidth: 0, gap: 3 },
    nickname: {
      fontFamily: fonts.bold,
      fontSize: 15,
      lineHeight: 18,
      letterSpacing: 0.75,
      textTransform: 'uppercase',
      color: colors.text,
    },
    rank: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 16, color: sidebar.textSecondary },
    nav: { flex: 1, marginTop: 14 },
    navContent: { gap: ITEM_GAP },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      height: ITEM_HEIGHT,
      paddingHorizontal: 11,
      borderRadius: 10,
    },
    highlight: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: ITEM_HEIGHT,
      borderRadius: 10,
      backgroundColor: sidebar.activeBackground,
      boxShadow: `inset 3px 0 0 ${sidebar.indicator}, 0 0 14px rgba(0, 0, 0, ${palette.name === 'light' ? 0.08 : 0.25})`,
    },
    itemPressed: { backgroundColor: sidebar.pressedBackground },
    pressed: { opacity: 0.8 },
    iconSlot: { width: 20, alignItems: 'center' },
    // Only as wide as its words, so a badge sits right after them.
    itemLabel: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 15 },
    badge: {
      borderRadius: 999,
      paddingHorizontal: 8,
      paddingVertical: 2,
      backgroundColor: sidebar.badgeBackground,
      boxShadow: `inset 0 0 0 1px ${sidebar.badgeBorder}`,
    },
    badgeText: { fontFamily: fonts.semibold, fontSize: 11, color: sidebar.badgeText },
    footer: {
      gap: 8,
      paddingTop: 14,
      borderTopWidth: 1,
      borderTopColor: sidebar.border,
    },
  });
};
