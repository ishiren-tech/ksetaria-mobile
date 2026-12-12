// Sign-in and sign-up, on the frosted glass over the black gate: light text,
// faint glass fields, white links and focus.

/** The frosted night the forms sit on, as one solid colour. */
export const NIGHT_GROUND = '#060509';

export const night = {
  textPrimary: '#f1f4fb',
  textSecondary: 'rgba(225, 222, 240, 0.62)',
  fieldText: 'rgba(225, 222, 240, 0.5)',
  fieldBorder: 'rgba(220, 214, 255, 0.2)',
  fieldFocusBorder: 'rgba(255, 255, 255, 0.92)',
  fieldFocusGlow: 'rgba(255, 255, 255, 0.16)',
  fieldSurface: 'rgba(255, 255, 255, 0.06)',
  title: '#ffffff',
  labelActive: '#ffffff',
  link: '#ffffff',
  linkPressed: 'rgba(255, 255, 255, 0.6)',
  error: '#f87171',
  errorStrong: '#fca5a5',
  errorSurface: 'rgba(248, 113, 113, 0.12)',
  success: '#4ade80',
} as const;

/** Blue running into violet and on to orchid: the wordmark. */
export const SKY_TEXT_GRADIENT = ['#5f8bea', '#8a6fe6', '#b47ddf'] as const;

/** The primary button's face: dark glass, faintly violet, as Start Journey's. */
export const PRIMARY_BUTTON_FACE = 'linear-gradient(180deg, #1c1833 0%, #0d0b18 100%)';

/** The buttons' corners: fully round, as Start Journey's pill. */
export const STAR_POINT_CORNERS = {
  borderTopLeftRadius: 999,
  borderTopRightRadius: 999,
  borderBottomRightRadius: 999,
  borderBottomLeftRadius: 999,
} as const;

/** Linear interpolation between hex colours, for per-letter gradient text. */
export function gradientColorAt(stops: readonly string[], t: number): string {
  const clamped = Math.min(1, Math.max(0, t));
  const scaled = clamped * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.floor(scaled));
  const local = scaled - index;
  const from = hexToRgb(stops[index]);
  const to = hexToRgb(stops[index + 1]);
  const mix = from.map((channel, i) => Math.round(channel + (to[i] - channel) * local));
  return `rgb(${mix[0]}, ${mix[1]}, ${mix[2]})`;
}

function hexToRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}
