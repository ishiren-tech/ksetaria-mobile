import { useQueryClient } from '@tanstack/react-query';
import { router, usePathname, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { Component, useEffect, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FamiliarStage } from '@/components/familiar/FamiliarStage';
import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/ui';
import { QURINOA_PRESENTATION } from '@/lib/familiars/qurinoa';
import { useThemedStyles } from '@/lib/themeContext';
import { fonts, type Palette } from '@/theme';

/*
 * What shows when something breaks while the app is drawing, in place of the
 * app closing: Qurinoa, thinking it over, and a way to try again. Both are
 * exported as Expo Router's `ErrorBoundary`: PageErrorScreen by every signed-in
 * page, so only that page is replaced and the sidebar, the theme and the
 * sign-in stay; RootErrorScreen by app/_layout, for anything else.
 */

const TITLE = 'Hmm… something went wrong';
const MESSAGE = 'Qurinoa is looking into it. Anything you’ve already saved is still there.';

/** Shows nothing in place of its children if they break: if she is what broke, the message still shows. */
class OrNothing extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  render() {
    return this.state.broken ? null : this.props.children;
  }
}

function ErrorMessage({
  error,
  onRetry,
  onHome,
}: {
  error: Error;
  onRetry: () => void;
  onHome?: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <SafeAreaView style={styles.fill}>
      <ScrollView contentContainerStyle={styles.content} alwaysBounceVertical={false}>
        <View style={styles.stage} accessible accessibilityLabel="Qurinoa, thinking">
          <OrNothing>
            <FamiliarStage expression={QURINOA_PRESENTATION.expressions.busy} />
          </OrNothing>
        </View>
        <Text style={styles.title} variant="heading" accessibilityRole="header">
          {TITLE}
        </Text>
        <Text style={styles.message}>{MESSAGE}</Text>
        {__DEV__ ? (
          <Text style={styles.message} variant="caption">
            {error.message}
          </Text>
        ) : null}
        <View style={styles.buttons}>
          <Pressable
            onPress={onRetry}
            accessibilityRole="button"
            style={({ pressed }) => [styles.button, styles.retry, pressed && styles.pressed]}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
          {onHome ? (
            <Pressable
              onPress={onHome}
              accessibilityRole="button"
              style={({ pressed }) => [styles.button, styles.home, pressed && styles.pressed]}>
              <Text style={styles.homeText}>Back to Home</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** The whole app broke: trying again starts it over from its first screen. */
export function RootErrorScreen({ error, retry }: ErrorBoundaryProps) {
  // It may have broken before the launch screen was lifted.
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  return (
    <View style={rootStyle}>
      <ErrorMessage error={error} onRetry={() => void retry()} />
    </View>
  );
}

/** A signed-in page broke: it alone is replaced, and Home is a tap away. */
export function PageErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const queryClient = useQueryClient();
  const isHome = usePathname() === '/';
  return (
    <ErrorMessage
      error={error}
      onRetry={() => {
        // What the page had loaded may be what broke it: loaded afresh.
        queryClient.removeQueries({ type: 'inactive' });
        void retry();
      }}
      onHome={isHome ? undefined : () => router.replace('/')}
    />
  );
}

// The black the app opens on, outside any theme.
const rootStyle = { flex: 1, backgroundColor: '#000000' } as const;

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    fill: { flex: 1 },
    // Clear of the buttons floating along the bottom.
    content: {
      flexGrow: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      paddingHorizontal: 28,
      paddingTop: 24,
      paddingBottom: 100,
    },
    stage: { width: 210, height: 260, marginBottom: 12 },
    title: { textAlign: 'center' },
    message: { textAlign: 'center', maxWidth: 320 },
    buttons: { width: '100%', maxWidth: 280, gap: 12, marginTop: 16 },
    // The familiar's consent card's pair (FamiliarConsent).
    button: { height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
    pressed: { opacity: 0.7 },
    retry: { backgroundColor: light ? '#475569' : '#64748b' },
    retryText: { fontFamily: fonts.medium, color: '#ffffff' },
    home: {
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.2)',
    },
    homeText: { fontFamily: fonts.medium, color: light ? '#334155' : '#e2e8f0' },
  });
};
