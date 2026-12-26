import { Stack, ThemeProvider, usePathname, useTheme } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useAuth } from '@/auth/AuthProvider';
import { AuthBackdrop, PortalFlash } from '@/components/auth/AuthBackdrop';
import { useJourney } from '@/lib/journey';
import { PressSoundContext } from '@/lib/sounds';

/**
 * Start, sign-in and sign-up share one sky, drawn here behind their stack.
 * The screens are see-through and fade only their own content, one out before
 * the next comes in (components/auth/pageFade); the sky stays put and frosts
 * over once the person leaves Start. Their buttons are felt but not heard: the
 * portal is the sound here.
 */
export default function AuthLayout() {
  const { state } = useAuth();
  const { started, portal } = useJourney();
  const isSignedIn = state.status === 'signed-in';
  // Sign-in stays up through the portal's dive, signed in or not.
  const entering = portal !== 'idle';
  const frosted = usePathname() !== '/start';
  // The app's theme paints screens dark; here they must let the sky through.
  const theme = useTheme();
  const clearTheme = { ...theme, colors: { ...theme.colors, background: 'transparent' } };

  return (
    <View style={styles.screen}>
      <AuthBackdrop frosted={frosted} />
      <PressSoundContext value={false}>
        <ThemeProvider value={clearTheme}>
          <Stack
            screenOptions={{
              headerShown: false,
              // The sky gate is at night, so the status bar takes light text.
              statusBarStyle: 'light',
              contentStyle: styles.transparent,
              // Each page fades itself (pageFade).
              animation: 'none',
            }}>
            <Stack.Protected guard={!started}>
              <Stack.Screen name="start" />
            </Stack.Protected>
            <Stack.Protected guard={started && (!isSignedIn || entering)}>
              <Stack.Screen name="sign-in" />
              <Stack.Screen name="sign-up" />
              <Stack.Screen name="google-sign-up" />
            </Stack.Protected>
          </Stack>
        </ThemeProvider>
      </PressSoundContext>
      <PortalFlash />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  transparent: { backgroundColor: 'transparent' },
});
