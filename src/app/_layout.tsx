import {
  Outfit_300Light,
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
  Outfit_700Bold,
  Outfit_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/outfit';
import { ComicNeue_700Bold } from '@expo-google-fonts/comic-neue';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AuthProvider, useAuth } from '@/auth/AuthProvider';
import { RootErrorScreen } from '@/components/app/ErrorScreen';
import { JourneyProvider, useJourney } from '@/lib/journey';
import { clearAlarms } from '@/lib/reminderAlarms';
import { clearWidgets } from '@/widgets/sync';
import { colors, fonts } from '@/theme';

// The launch screen is plain black (app.json), as the Start screen's opening is. The
// Start screen lifts it once its logo is ready to light up, so nothing dark shows
// between the two; this layout only lifts it itself if that never comes.
SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true, duration: 600 });

/** Shown if the app breaks anywhere its pages' own boundary doesn't reach. */
export { RootErrorScreen as ErrorBoundary };

/** Between the auth screens and the app: a fade, not a slide. */
/**
 * Behind both while they cross-fade: the black the portal's dive ends in, so
 * no grey shows between it and the app coming up (components/app/ArrivalVeil).
 */
const BEHIND = '#000000';
const FADE = { animation: 'fade', animationDuration: 450 } as const;

const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent,
    background: BEHIND,
    card: colors.backgroundRaised,
    text: colors.text,
    border: colors.border,
  },
};

function RootNavigator() {
  const { state } = useAuth();
  const { started, portal } = useJourney();

  useEffect(() => {
    if (state.status === 'loading') return;
    const timer = setTimeout(() => SplashScreen.hideAsync(), 3000);
    return () => clearTimeout(timer);
  }, [state.status]);

  // Signed out: the Home Screen widgets stop showing the last person's day,
  // and their reminders stop ringing. Not when the server is only out of reach.
  useEffect(() => {
    if (state.status !== 'signed-out') return;
    clearAlarms();
    void clearWidgets();
  }, [state.status]);

  if (state.status === 'loading') return null;
  // Not "in" until the sign-in portal has finished playing.
  const isSignedIn = state.status === 'signed-in' && portal === 'idle';

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.backgroundRaised },
        headerTintColor: colors.text,
        headerTitleStyle: { fontFamily: fonts.semibold },
        contentStyle: { backgroundColor: BEHIND },
      }}>
      {/* Every launch opens on Start, in the (auth) group. Once "Start
          Journey" is tapped, the router moves to the first screen now
          allowed: the app when signed in, sign-in when not. */}
      <Stack.Protected guard={!(started && isSignedIn)}>
        <Stack.Screen
          name="(auth)"
          options={{ headerShown: false, statusBarStyle: 'dark', ...FADE }}
        />
      </Stack.Protected>
      <Stack.Protected guard={started && isSignedIn}>
        <Stack.Screen name="(app)" options={{ headerShown: false, ...FADE }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, staleTime: 30_000 } },
      })
  );
  const [fontsLoaded] = useFonts({
    Outfit_300Light,
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
    Outfit_700Bold,
    Outfit_800ExtraBold,
    ComicNeue_700Bold,
  });

  if (!fontsLoaded) return null;

  return (
    // Gestures (Daily Logs' drag to another date) need a root to report to.
    <GestureHandlerRootView style={rootStyles.root}>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <JourneyProvider>
            <ThemeProvider value={navigationTheme}>
              <StatusBar style="light" />
              <RootNavigator />
            </ThemeProvider>
          </JourneyProvider>
        </AuthProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const rootStyles = StyleSheet.create({ root: { flex: 1, backgroundColor: BEHIND } });
