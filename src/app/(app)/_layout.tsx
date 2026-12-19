import { Stack, ThemeProvider, useTheme } from 'expo-router';

import { AppShell } from '@/components/app/AppShell';
import { useTheme as useAppTheme } from '@/lib/themeContext';

/**
 * The signed-in pages, inside the shared shell (background, drawer, cards).
 * The screens are see-through over the shell's background and swap in place,
 * as the web swaps pages; each page fades its own content in (AppPage), so
 * two see-through pages never cross-fade over each other.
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
          animation: 'none',
          // The native stack sets the status bar per screen.
          statusBarStyle: palette.statusBar,
        }}
      />
    </ThemeProvider>
  );
}
