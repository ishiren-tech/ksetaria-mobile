import { Stack, ThemeProvider, useTheme } from 'expo-router';

import { AppShell } from '@/components/app/AppShell';
import { useTheme as useAppTheme } from '@/lib/themeContext';

/**
 * The signed-in pages, inside the shared shell (background, drawer, cards).
 * The screens are see-through over the aurora and swap with a quick fade,
 * as the web swaps pages in place.
 */
export default function AppLayout() {
  return (
    <AppShell>
      <Pages />
    </AppShell>
  );
}

/** Inside the shell, so the status bar can follow the user's theme. */
function Pages() {
  const theme = useTheme();
  const palette = useAppTheme();
  const clearTheme = { ...theme, colors: { ...theme.colors, background: 'transparent' } };

  return (
    <ThemeProvider value={clearTheme}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: 'transparent' },
          animation: 'fade',
          animationDuration: 200,
          // The native stack sets the status bar per screen.
          statusBarStyle: palette.statusBar,
        }}
      />
    </ThemeProvider>
  );
}
