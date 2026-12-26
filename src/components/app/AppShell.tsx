import { BlurView } from 'expo-blur';
import { usePathname } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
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
import { tapHaptic } from '@/lib/haptics';
import { ThemeProvider, useTheme, useThemedStyles } from '@/lib/themeContext';
import type { Palette } from '@/theme';

import { ArrivalVeil } from './ArrivalVeil';
import { WaveBackground } from './WaveBackground';
import type { FooterKey } from './nav';
import { ProfilePopup } from './ProfilePopup';
import { SidebarMenu } from './SidebarMenu';
import { SparkLauncher } from './SparkLauncher';
import { SettingsCard } from '@/components/settings/SettingsCard';
import { SubscriptionCard } from '@/components/subscription/SubscriptionCard';
import { WelcomeMessageGate } from '@/components/welcome/WelcomeMessage';
import { useSignedInUser } from '@/auth/AuthProvider';
import { FamiliarChatProvider } from '@/components/familiar/FamiliarChatProvider';
import { FamiliarLauncher } from '@/components/familiar/FamiliarLauncher';
import { FocusCard } from '@/components/focus/FocusCard';
import { FocusLauncher } from '@/components/focus/FocusLauncher';
import { FocusProvider } from '@/components/focus/FocusProvider';
import { hasFamiliarAccess } from '@/lib/familiar';
import { ReminderAlarmGate } from '@/components/reminders/ReminderAlarm';
import { useWidgetSync } from '@/widgets/sync';

/*
 * Everything around the signed-in pages, after ksetaria-web's SidebarShell at
 * its mobile width: the user's theme (ThemeProvider), the aurora background, the side drawer that the
 * page slides aside to show (as in the Facebook app), and the cards the drawer opens (Profile, Settings,
 * Adventurer Pass) and Focus, opened from its button by the familiar chat's. Pages open the drawer through useAppShell().
 */

type CardKey = Exclude<FooterKey, 'sign-out'>;

type AppShellValue = { openMenu: () => void };

const AppShellContext = createContext<AppShellValue | null>(null);

export function useAppShell(): AppShellValue {
  const context = useContext(AppShellContext);
  if (!context) throw new Error('useAppShell must be used inside AppShell');
  return context;
}

/** How far behind the sidebar starts as the page slides aside. */
const PARALLAX = 0.3;
/** Critically damped and clamped: it glides into place without bouncing. */
const SLIDE_SPRING = { stiffness: 260, damping: 32, mass: 1, overshootClamping: true };
/** A flick faster than this (points per second) opens or closes it. */
const FLICK = 500;
/** The strip at the page's left edge that a drag to the right opens it from. */
const EDGE = 16;

/** min(84vw, 300px), the web's mobile drawer width. */
const drawerWidth = (screenWidth: number) => Math.min(screenWidth * 0.84, 300);

export function AppShell({ children }: { children: ReactNode }) {
  // Today's tasks and reminders, out to the Home Screen widgets.
  useWidgetSync();
  return (
    <ThemeProvider>
      <ThemedShell>{children}</ThemedShell>
    </ThemeProvider>
  );
}

/**
 * The shade's blur, there only while the sidebar is out or moving: left in
 * place at nothing, it was still a full-screen blur drawn on every frame.
 * It watches the slide on the UI thread and re-renders by itself, so the
 * shell, and a drag in progress on it, are never re-rendered for it.
 */
function ShadeBlur({
  progress,
  tint,
}: {
  progress: SharedValue<number>;
  tint: ComponentProps<typeof BlurView>['tint'];
}) {
  const [shown, setShown] = useState(false);
  useAnimatedReaction(
    () => progress.get() > 0,
    (now, before) => {
      if (now !== before) scheduleOnRN(setShown, now);
    }
  );
  return shown ? <BlurView style={StyleSheet.absoluteFill} intensity={30} tint={tint} /> : null;
}

function ThemedShell({ children }: { children: ReactNode }) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { width } = useWindowDimensions();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [card, setCard] = useState<CardKey | null>(null);
  const menuWidth = drawerWidth(width);
  const { user } = useSignedInUser();
  // The Focus timer's and spark's buttons are Home's alone.
  const onHome = usePathname() === '/';

  // How far open the sidebar is, 0 to 1. It is moved on the UI thread from
  // the moment it is asked, so a page rendering at the same time (picked from
  // the sidebar) can't hold the slide up.
  const progress = useSharedValue(0);
  const dragStart = useSharedValue(0);

  const openMenu = useCallback(() => {
    progress.set(withSpring(1, SLIDE_SPRING));
    setMenuOpen(true);
  }, [progress]);
  const closeMenu = useCallback(() => {
    progress.set(withSpring(0, SLIDE_SPRING));
    setMenuOpen(false);
  }, [progress]);
  const value = useMemo(() => ({ openMenu }), [openMenu]);

  // Dragged: the page follows the finger, then settles open or shut by where
  // it was let go and how fast it was going.
  const dragActivate = () => {
    'worklet';
    dragStart.set(progress.get());
  };
  const dragUpdate = (event: { translationX: number }) => {
    'worklet';
    progress.set(Math.min(Math.max(dragStart.get() + event.translationX / menuWidth, 0), 1));
  };
  const settleMenu = (next: boolean) => {
    if (next !== menuOpen) tapHaptic();
    setMenuOpen(next);
  };
  const dragEnd = (event: { velocityX: number }) => {
    'worklet';
    const open =
      event.velocityX > FLICK ? true : event.velocityX < -FLICK ? false : progress.get() > 0.5;
    progress.set(
      withSpring(open ? 1 : 0, { ...SLIDE_SPRING, velocity: event.velocityX / menuWidth })
    );
    scheduleOnRN(settleMenu, open);
  };
  // From the page's left edge, to open it.
  const edgeDrag = usePanGesture({
    enabled: !menuOpen,
    activeOffsetX: 10,
    failOffsetY: [-12, 12],
    onActivate: dragActivate,
    onUpdate: dragUpdate,
    onDeactivate: dragEnd,
  });
  // On what shows of the page, to close it.
  const shadeDrag = usePanGesture({
    enabled: menuOpen,
    activeOffsetX: [-10, 10],
    failOffsetY: [-12, 12],
    onActivate: dragActivate,
    onUpdate: dragUpdate,
    onDeactivate: dragEnd,
  });

  const drawerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (progress.get() - 1) * menuWidth * PARALLAX }],
  }));
  const pageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.get() * menuWidth }],
  }));
  const shadeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 1], [0, 1]),
  }));

  return (
    <AppShellContext.Provider value={value}>
      <FamiliarChatProvider>
        <FocusProvider>
          <View style={styles.screen}>
            {/* The sidebar lies underneath the page, uncovered as the page slides
              right (as in the Facebook app); it drifts in a little as it shows. */}
            <Animated.View
              pointerEvents={menuOpen ? 'auto' : 'none'}
              style={[styles.drawer, { width: menuWidth }, drawerStyle]}>
              <SidebarMenu
                onClose={closeMenu}
                onOpenProfile={() => setProfileOpen(true)}
                onOpenCard={setCard}
              />
            </Animated.View>

            {/* The page, pushed aside to show the sidebar. */}
            <Animated.View style={[styles.page, pageStyle]}>
              <WaveBackground />
              {/* Every page lies on one frosted sheet over the background, as Home's
                dashboard does. It is the shell's, drawn once, rather than each
                page's, so there is one blur to move and none to swap. */}
              <BlurView style={StyleSheet.absoluteFill} intensity={20} tint={palette.blurTint} />
              <View style={[StyleSheet.absoluteFill, styles.sheet]} pointerEvents="none" />
              {children}

              {/* The familiar chat's orb, on every page, for Pro and above, and
                on Home the Focus timer's to its left and the spark's to its right. */}
              {hasFamiliarAccess(user.subscription) ? <FamiliarLauncher /> : null}
              {onHome ? <FocusLauncher /> : null}
              {onHome ? <SparkLauncher /> : null}

              {/* Pushed aside, the page blurs and dims; a tap on what shows of it slides it back. */}
              <GestureDetector gesture={shadeDrag}>
                <Animated.View
                  pointerEvents={menuOpen ? 'auto' : 'none'}
                  style={[StyleSheet.absoluteFill, styles.pageShade, shadeStyle]}>
                  {/* Blurred, and cut off square at the page's edge. */}
                  <ShadeBlur progress={progress} tint={palette.blurTint} />
                  <Pressable
                    style={StyleSheet.absoluteFill}
                    onPress={closeMenu}
                    accessibilityRole="button"
                    accessibilityLabel="Close sidebar menu"
                  />
                </Animated.View>
              </GestureDetector>

              {/* A drag to the right from the left edge pulls the sidebar out. */}
              {menuOpen ? null : (
                <GestureDetector gesture={edgeDrag}>
                  <View style={styles.edge} />
                </GestureDetector>
              )}
            </Animated.View>

            {/* In-App reminders ring as alarms; this is their screen in the app. */}
            <ReminderAlarmGate />

            <ProfilePopup visible={profileOpen} onClose={() => setProfileOpen(false)} />
            <SettingsCard visible={card === 'settings'} onClose={() => setCard(null)} />
            <SubscriptionCard visible={card === 'pass'} onClose={() => setCard(null)} />
            {/* Once, for a new adventurer: the Administrator's greeting, the
              avatar creator, then their name. */}
            <WelcomeMessageGate />
            <FocusCard />
            {/* Up out of the portal's black, never the grey page before Home draws. */}
            <ArrivalVeil />
          </View>
        </FocusProvider>
      </FamiliarChatProvider>
    </AppShellContext.Provider>
  );
}

const makeStyles = (palette: Palette) =>
  StyleSheet.create({
    // The sidebar's colour, behind both: no gap shows as the page slides.
    screen: { flex: 1, backgroundColor: palette.sidebar.background },
    // A crisp line down its right side where the page meets it.
    drawer: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: palette.sidebar.border,
    },
    page: {
      flex: 1,
      overflow: 'hidden',
      backgroundColor: palette.background,
    },
    // The page's sheet, after Home's (.home-dashboard-card): Blanc washes it slate.
    sheet: {
      backgroundColor:
        palette.name === 'light' ? 'rgba(148, 163, 184, 0.32)' : palette.surfaceGlass,
    },
    edge: { position: 'absolute', top: 0, bottom: 0, left: 0, width: EDGE },
    pageShade: {
      backgroundColor: palette.name === 'light' ? 'rgba(15, 23, 42, 0.06)' : 'rgba(0, 0, 0, 0.18)',
    },
  });
