import { createContext, useContext, type ReactNode } from 'react';

import { useUserSettings } from '@/lib/queries';
import { palettes, type Palette, type ThemeName } from '@/theme';

/*
 * The signed-in app's theme: Settings > Appearance saves `themeId` with the
 * user's settings (1 dark, 2 light, as on the web), and everything inside
 * ThemeProvider follows it. Outside it (the sign-in screens) the app is dark.
 *
 * Components read the palette with useTheme, or build their StyleSheet from
 * it with useThemedStyles, which makes each one once per theme.
 */

const THEME_LIGHT = 2;

const ThemeContext = createContext<Palette>(palettes.dark);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const settings = useUserSettings();
  const name: ThemeName = settings.data?.themeId === THEME_LIGHT ? 'light' : 'dark';
  const palette = palettes[name];
  return <ThemeContext.Provider value={palette}>{children}</ThemeContext.Provider>;
}

/** The current theme's colours. */
export function useTheme(): Palette {
  return useContext(ThemeContext);
}

const styleCache = new WeakMap<object, Map<string, unknown>>();

/**
 * Styles made from the current theme: pass a factory defined outside the
 * component (so it's the same function each render); each theme's result is
 * made once and reused.
 */
export function useThemedStyles<T>(factory: (palette: Palette) => T): T {
  const palette = useTheme();
  let byTheme = styleCache.get(factory);
  if (!byTheme) {
    byTheme = new Map();
    styleCache.set(factory, byTheme);
  }
  let styles = byTheme.get(palette.name) as T | undefined;
  if (!styles) {
    styles = factory(palette);
    byTheme.set(palette.name, styles);
  }
  return styles;
}
