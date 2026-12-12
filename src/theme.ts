// Ksetaria's Noir theme, taken from ksetaria-web/src/styles/themes/noir.

import type { TaskStatusValue } from '@/lib/types';

export const colors = {
  /** The page ground under the aurora (.default-background). */
  background: '#18181b',
  backgroundRaised: '#12151a',
  /** Glass over the aurora: the mobile page header (--surface-glass). */
  surfaceGlass: 'rgba(0, 0, 0, 0.42)',
  surface: 'rgba(255, 255, 255, 0.06)',
  surfaceStrong: 'rgba(255, 255, 255, 0.1)',
  field: 'rgba(15, 23, 42, 0.55)',
  border: 'rgba(255, 255, 255, 0.12)',
  borderStrong: 'rgba(255, 255, 255, 0.22)',
  text: '#f8fafc',
  textMuted: 'rgba(226, 232, 240, 0.72)',
  textDim: 'rgba(226, 232, 240, 0.45)',
  accent: '#8b5cf6',
  accentDeep: '#7c3aed',
  accentSoft: 'rgba(139, 92, 246, 0.18)',
  accentText: '#c4b5fd',
  coin: '#fbbf24',
  danger: '#f87171',
  dangerSoft: 'rgba(248, 113, 113, 0.14)',
  /** Grey action buttons (--action-add-bg). */
  action: '#4b5563',
  actionPressed: '#6b7280',
} as const;

/** The side drawer (themes/noir/sidebar.css). */
export const sidebar = {
  background: '#12151a',
  textPrimary: 'rgba(248, 250, 252, 0.9)',
  textSecondary: 'rgba(248, 250, 252, 0.8)',
  activeBackground: 'rgba(75, 85, 99, 0.6)',
  indicator: '#9ca3af',
  pressedBackground: 'rgba(255, 255, 255, 0.12)',
  border: 'rgba(255, 255, 255, 0.16)',
  badgeBackground: 'rgba(196, 181, 253, 0.18)',
  badgeBorder: 'rgba(196, 181, 253, 0.45)',
  badgeText: '#e9d5ff',
} as const;

export const statusColors: Record<TaskStatusValue, string> = {
  1: '#94a3b8',
  2: '#38d9fc',
  3: '#34e07f',
  4: '#f87171',
};

/*
 * The two themes as named colours, for components that follow the user's
 * theme (Settings > Appearance) through useTheme / useThemedStyles in
 * lib/themeContext. Dark is Noir, above; light is ksetaria-web's Blanc
 * (themes/blanc and its refinements/tokens.css). `colors`, `sidebar` and
 * `statusColors` above stay as the dark values for what is not yet themed.
 */
const darkTokens = {
  name: 'dark' as 'dark' | 'light',
  /** BlurView tint and status bar text. */
  blurTint: 'dark' as 'dark' | 'light',
  statusBar: 'light' as 'dark' | 'light',
  ...colors,
  /** Card titles and headings (--card-heading-color). */
  heading: '#f8fafc',
  /** Text on the grey action buttons. */
  onAction: '#ffffff',
  /** A pressed row or icon button. */
  pressed: 'rgba(255, 255, 255, 0.12)',
  /** A widget or list row: the Noir widget card. */
  card: 'rgba(18, 18, 22, 0.72)',
  cardBorder: 'rgba(255, 255, 255, 0.08)',
  cardPressed: 'rgba(32, 33, 41, 0.82)',
  cardShadow: 'none',
  /** Behind the drawer and the cards that float over a page. */
  scrim: 'rgba(0, 0, 0, 0.42)',
  /** The aurora's ribbons, and the veil that fades them into the ground. */
  aurora: ['#3b82f6', '#a78bfa', '#93c5fd', '#c4b5fd', '#60a5fa'] as readonly string[],
  auroraVeil: '#000000',
  auroraOpacity: [0.52, 0.66] as readonly number[],
  sidebar: { ...sidebar, activeText: 'rgba(248, 250, 252, 0.9)' },
  status: statusColors as Record<TaskStatusValue, string>,
};

/** The tokens with their values loosened to plain strings, so the light theme can differ. */
type Widen<T> = T extends string
  ? T
  : T extends readonly (infer U)[]
    ? readonly Widen<U>[]
    : T extends object
      ? { -readonly [K in keyof T]: Widen<T[K]> extends never ? never : Loose<T[K]> }
      : T;
type Loose<T> = T extends `${string}` ? (T extends 'dark' | 'light' ? T : string) : Widen<T>;
export type Palette = Widen<typeof darkTokens>;

const darkPalette: Palette = darkTokens;

const lightPalette: Palette = {
  name: 'light',
  blurTint: 'light',
  statusBar: 'dark',
  background: '#f8fafc',
  backgroundRaised: '#ffffff',
  surfaceGlass: 'rgba(255, 255, 255, 0.72)',
  surface: 'rgba(15, 23, 42, 0.05)',
  surfaceStrong: 'rgba(15, 23, 42, 0.08)',
  field: '#ffffff',
  border: 'rgba(15, 23, 42, 0.1)',
  borderStrong: 'rgba(15, 23, 42, 0.18)',
  text: '#1e293b',
  textMuted: 'rgba(100, 116, 139, 0.9)',
  textDim: 'rgba(100, 116, 139, 0.7)',
  accent: '#7c3aed',
  accentDeep: '#6d28d9',
  accentSoft: 'rgba(124, 58, 237, 0.12)',
  accentText: '#7c3aed',
  coin: '#d97706',
  danger: '#dc2626',
  dangerSoft: 'rgba(220, 38, 38, 0.1)',
  action: '#7c8ba2',
  actionPressed: '#64748b',
  heading: '#334155',
  onAction: '#ffffff',
  pressed: 'rgba(15, 23, 42, 0.06)',
  card: 'rgba(241, 245, 249, 0.72)',
  cardBorder: 'rgba(15, 23, 42, 0.1)',
  cardPressed: 'rgba(226, 232, 240, 0.9)',
  cardShadow: '0 4px 12px rgba(15, 23, 42, 0.05)',
  scrim: 'rgba(148, 163, 184, 0.28)',
  aurora: ['#93c5fd', '#a5b4fc', '#c4b5fd', '#ddd6fe', '#7dd3fc'],
  auroraVeil: '#f8fafc',
  auroraOpacity: [0.64, 0.78],
  sidebar: {
    background: '#eef2f7',
    textPrimary: 'rgba(15, 23, 42, 0.9)',
    textSecondary: 'rgba(71, 85, 105, 0.88)',
    activeBackground: '#64748b',
    activeText: '#ffffff',
    indicator: '#334155',
    pressedBackground: 'rgba(15, 23, 42, 0.06)',
    border: 'rgba(15, 23, 42, 0.12)',
    badgeBackground: 'rgba(124, 58, 237, 0.1)',
    badgeBorder: 'rgba(124, 58, 237, 0.35)',
    badgeText: '#6d28d9',
  },
  status: { 1: '#475569', 2: '#2563eb', 3: '#16a34a', 4: '#dc2626' },
};

export const palettes = { dark: darkPalette, light: lightPalette } as const;
export type ThemeName = keyof typeof palettes;

export const fonts = {
  light: 'Outfit_300Light',
  regular: 'Outfit_400Regular',
  medium: 'Outfit_500Medium',
  semibold: 'Outfit_600SemiBold',
  bold: 'Outfit_700Bold',
  extrabold: 'Outfit_800ExtraBold',
  /** The familiar's speech bubble: a comic-book hand. */
  comic: 'ComicNeue_700Bold',
} as const;

export const radius = { sm: 10, md: 14, lg: 20, pill: 999 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Noir colours that have a Blanc counterpart (statuses, priorities, categories, accents). */
const LIGHT_OF: Record<string, string> = {
  '#ffffff': '#1e293b',
  '#f8fafc': '#1e293b',
  '#c4b5fd': '#7c3aed',
  '#a78bfa': '#7c3aed',
  '#e9d5ff': '#6d28d9',
  '#f87171': '#dc2626',
  '#ff6b81': '#dc2626',
  '#fca5a5': '#dc2626',
  '#fbbf24': '#d97706',
  '#facc15': '#ca8a04',
  '#eab308': '#b45309',
  '#fb923c': '#ea580c',
  '#60a5fa': '#2563eb',
  '#93c5fd': '#2563eb',
  '#38d9fc': '#2563eb',
  '#4ade80': '#16a34a',
  '#34e07f': '#16a34a',
  '#c084fc': '#7c3aed',
  '#94a3b8': '#475569',
  '#a3b1c6': '#64748b',
  '#64748b': '#94a3b8',
};

/**
 * A colour as the current theme draws it: unchanged in dark; in light, its
 * Blanc counterpart, or for a translucent white or pale slate, the same in
 * slate ink. For colours that come with data (chart series) or from shared
 * tables, where a stylesheet factory can't choose.
 */
export function themeColor(palette: Palette, color: string): string {
  if (palette.name !== 'light' || !color) return color;
  const mapped = LIGHT_OF[color.toLowerCase()];
  if (mapped) return mapped;
  const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(color);
  if (!m) return color;
  const [r, g, b, a] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (r === 255 && g === 255 && b === 255) return `rgba(15, 23, 42, ${Math.min(0.9, a * 0.85)})`;
  if (r === 226 && g === 232 && b === 240) return `rgba(51, 65, 85, ${Math.max(a, 0.6)})`;
  if (r === 148 && g === 163 && b === 184) return `rgba(71, 85, 105, ${Math.max(a, 0.6)})`;
  return color;
}
