import { BlurView } from 'expo-blur';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';

import { ThemeProvider, useTheme, useThemedStyles } from '@/lib/themeContext';
import type { Palette } from '@/theme';

import { AuroraBackground } from './AuroraBackground';
import type { FooterKey } from './nav';
import { ProfilePopup } from './ProfilePopup';
import { SidebarMenu } from './SidebarMenu';
import { SettingsCard } from '@/components/settings/SettingsCard';
import { SubscriptionCard } from '@/components/subscription/SubscriptionCard';
import { AvatarCreatorGate } from '@/components/avatar/AvatarCreator';
import { WelcomeMessageGate } from '@/components/welcome/WelcomeMessage';
import { useSignedInUser } from '@/auth/AuthProvider';
import { FamiliarChatProvider } from '@/components/familiar/FamiliarChatProvider';
import { FamiliarLauncher } from '@/components/familiar/FamiliarLauncher';
import { hasFamiliarAccess } from '@/lib/familiar';
import { ReminderAlarmGate } from '@/components/reminders/ReminderAlarm';

/*
 * Everything around the signed-in pages, after ksetaria-web's SidebarShell at
 * its mobile width: the user's theme (ThemeProvider), the aurora background, the side drawer that the
 * page slides aside to show (as in the Facebook app), and the cards the drawer opens (Profile, Settings,
 * Adventurer Pass). Pages open the drawer through useAppShell().
 */

type CardKey = Exclude<FooterKey, 'sign-out'>;

type AppShellValue = { openMenu: () => void };

const AppShellContext = createContext<AppShellValue | null>(null);

export function useAppShell(): AppShellValue {
  const context = useContext(AppShellContext);
  if (!context) throw new Error('useAppShell must be used inside AppShell');
  return context;
}

/** How long the page takes to slide aside, and how far behind the sidebar starts. */
const SLIDE_MS = 280;
const PARALLAX = 0.3;

/** min(84vw, 300px), the web's mobile drawer width. */
const drawerWidth = (screenWidth: number) => Math.min(screenWidth * 0.84, 300);

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <ThemedShell>{children}</ThemedShell>
    </ThemeProvider>
  );
}

function ThemedShell({ children }: { children: ReactNode }) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const { width } = useWindowDimensions();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [card, setCard] = useState<CardKey | null>(null);

  const openMenu = useCallback(() => setMenuOpen(true), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const value = useMemo(() => ({ openMenu }), [openMenu]);
  const menuWidth = drawerWidth(width);
  const { user } = useSignedInUser();

  return (
    <AppShellContext.Provider value={value}>
      <FamiliarChatProvider>
        <View style={styles.screen}>
          {/* The sidebar lies underneath the page, uncovered as the page slides
              right (as in the Facebook app); it drifts in a little as it shows. */}
          <Animated.View
            pointerEvents={menuOpen ? 'auto' : 'none'}
            style={[
              styles.drawer,
              {
                width: menuWidth,
                transform: [{ translateX: menuOpen ? 0 : -menuWidth * PARALLAX }],
                transitionProperty: 'transform',
                transitionDuration: SLIDE_MS,
                transitionTimingFunction: 'ease',
              },
            ]}>
            <SidebarMenu
              onClose={closeMenu}
              onOpenProfile={() => setProfileOpen(true)}
              onOpenCard={setCard}
            />
          </Animated.View>

          {/* The page, pushed aside to show the sidebar. */}
          <Animated.View
            style={[
              styles.page,
              {
                transform: [{ translateX: menuOpen ? menuWidth : 0 }],
                transitionProperty: 'transform',
                transitionDuration: SLIDE_MS,
                transitionTimingFunction: 'ease',
              },
            ]}>
            <AuroraBackground />
            {children}

            {/* The familiar chat's orb, on every page, for Pro and above. */}
            {hasFamiliarAccess(user.subscription) ? <FamiliarLauncher /> : null}

            {/* Pushed aside, the page blurs and dims; a tap on what shows of it slides it back. */}
            <Animated.View
              pointerEvents={menuOpen ? 'auto' : 'none'}
              style={[
                StyleSheet.absoluteFill,
                styles.pageShade,
                {
                  opacity: menuOpen ? 1 : 0,
                  transitionProperty: 'opacity',
                  transitionDuration: SLIDE_MS,
                },
              ]}>
              {/* Blurred, and cut off square at the page's edge. */}
              <BlurView style={StyleSheet.absoluteFill} intensity={30} tint={palette.blurTint} />
              <Pressable
                style={StyleSheet.absoluteFill}
                onPress={closeMenu}
                accessibilityRole="button"
                accessibilityLabel="Close sidebar menu"
              />
            </Animated.View>
          </Animated.View>

          {/* In-App reminders ring as alarms; this is their screen in the app. */}
          <ReminderAlarmGate />

          <ProfilePopup visible={profileOpen} onClose={() => setProfileOpen(false)} />
          <SettingsCard visible={card === 'settings'} onClose={() => setCard(null)} />
          <SubscriptionCard visible={card === 'pass'} onClose={() => setCard(null)} />
          {/* Once, for someone with no avatar yet, as on the web. */}
          <AvatarCreatorGate />
          {/* Then the Administrator asks their name, once, as on the web. */}
          <WelcomeMessageGate />
        </View>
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
    pageShade: {
      backgroundColor: palette.name === 'light' ? 'rgba(15, 23, 42, 0.06)' : 'rgba(0, 0, 0, 0.18)',
    },
  });
