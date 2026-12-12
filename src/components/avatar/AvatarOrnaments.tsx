import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

/*
 * The avatar creator's decorations, from ksetaria-web's editorOrnaments.jsx
 * and avatarStageIcons.jsx: the stage tabs' icons, the leaves either side of
 * the title, the star divider, the card's corner flourishes, and the halo of
 * stars turning behind the preview.
 */

export const AC = {
  cardBg: 'rgba(54, 59, 70, 0.62)',
  cardBgSolid: '#363b46',
  cardBorder: 'rgba(226, 232, 240, 0.55)',
  title: '#f1f5f9',
  text: '#d4d9e1',
  muted: 'rgba(212, 217, 225, 0.6)',
  error: '#fca5a5',
  line: 'rgba(255, 255, 255, 0.14)',
  pillBg: '#424854',
  pillBorder: 'rgba(255, 255, 255, 0.16)',
  accent: '#78808e',
  accentPressed: '#878f9c',
  accentText: '#f8fafc',
  backBorder: 'rgba(255, 255, 255, 0.14)',
  optionBg: '#b38b6d',
  optionLoader: '#fbf6f0',
  select: '#7a5640',
  selectText: '#fbf6f0',
  progress: '#6f8f77',
  haloLine: 'rgba(226, 232, 240, 0.24)',
  haloStar: 'rgba(226, 232, 240, 0.5)',
  ornamentLine: 'rgba(226, 232, 240, 0.38)',
  ornamentMark: 'rgba(226, 232, 240, 0.62)',
  leaf: '#7cc08c',
  glow: 'rgba(124, 192, 140, 0.5)',
} as const;

const STAR_PATH = 'M12 1 C13 8 16 11 23 12 C16 13 13 16 12 23 C11 16 8 13 1 12 C8 11 11 8 12 1 Z';

// --- Stage icons: line icons, coloured by the tab ---------------------------------------

const ICONS: Record<string, (color: string) => ReactNode> = {
  face: () => (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M8.5 14 Q12 17.5 15.5 14" />
      <Path d="M9 10 h0.01 M15 10 h0.01" strokeWidth={3.4} />
    </>
  ),
  eyes: () => (
    <>
      <Path d="M2.5 12 C6.5 6 17.5 6 21.5 12 C17.5 18 6.5 18 2.5 12 Z" />
      <Circle cx={12} cy={12} r={3} />
    </>
  ),
  eyebrows: () => <Path d="M3.5 15 Q12 5 20.5 15" />,
  hair: () => (
    <>
      <Path d="M7.5 13.5 C7.5 17.5 9.5 20 12 20 C14.5 20 16.5 17.5 16.5 13.5" />
      <Path d="M4.5 18 C4 10.5 6.5 4 12 4 C17.5 4 20 10.5 19.5 18" />
      <Path d="M7 11.5 C9.5 11.5 12 10 13.5 7.5 C14.5 9.5 16 11 17.5 11.5" />
    </>
  ),
  mouth: () => <Path d="M4.5 10 Q12 18 19.5 10" />,
  makeup: () => (
    <>
      <Rect x={8} y={14} width={8} height={7.5} rx={1.2} />
      <Path d="M7.5 14 H16.5" />
      <Path d="M9.5 14 V8.5 L14.5 4 V14" />
    </>
  ),
  accessories: () => (
    <>
      <Circle cx={6.5} cy={13} r={4} />
      <Circle cx={17.5} cy={13} r={4} />
      <Path d="M10.5 12.5 Q12 11 13.5 12.5" />
    </>
  ),
};

export function StageIcon({
  stageId,
  color,
  size,
}: {
  stageId: string;
  color: string;
  size: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round">
      {ICONS[stageId]?.(color)}
    </Svg>
  );
}

// --- Title leaves, divider, corners -----------------------------------------------------

export function TitleLeaf({ size, flip = false }: { size: number; flip?: boolean }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      style={{ transform: [{ translateY: size * 0.15 }, { scaleX: flip ? -1 : 1 }] }}>
      <Path d="M3 19 C1 11 7 5 22 4 C22 14 16 20 7 19 Z" fill={AC.leaf} />
      <Path
        d="M2 21 C8 15 13 11 19 7"
        fill="none"
        stroke={AC.cardBgSolid}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function StarDivider({ width }: { width: number }) {
  return (
    <Svg width={width} height={(width * 24) / 300} viewBox="0 0 300 24">
      <Path d="M2 12 H130 M170 12 H298" stroke={AC.line} strokeWidth={2} strokeLinecap="round" />
      <Path d={STAR_PATH} fill={AC.text} transform="translate(141 3) scale(0.75)" />
    </Svg>
  );
}

function Corner({ size, flip }: { size: number; flip?: boolean }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      style={[styles.corner, flip ? { right: 5, transform: [{ scaleX: -1 }] } : { left: 5 }]}>
      <Path
        d="M8 54 V34 C8 19.6 19.6 8 34 8 H54"
        fill="none"
        stroke={AC.ornamentLine}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <Path
        d="M12 42 V34 C12 21.85 21.85 12 34 12 H42"
        fill="none"
        stroke={AC.ornamentLine}
        strokeWidth={1.1}
        strokeLinecap="round"
        opacity={0.7}
      />
      <Circle cx={8} cy={60} r={1.6} fill={AC.ornamentMark} />
      <Circle cx={60} cy={8} r={1.6} fill={AC.ornamentMark} />
      <Path d={STAR_PATH} fill={AC.ornamentMark} transform="translate(22 22) scale(0.5)" />
    </Svg>
  );
}

export function CardCorners({ size }: { size: number }) {
  return (
    <>
      <Corner size={size} />
      <Corner size={size} flip />
    </>
  );
}

// --- The halo behind the preview ----------------------------------------------------------

const HALO_CENTRE = 70;
const HALO_RINGS = [
  {
    id: 'outer',
    radius: 56,
    stars: [
      { angle: 0, size: 12 },
      { angle: 180, size: 12 },
      { angle: 270, size: 7 },
      { angle: 118, size: 5 },
    ],
    dots: [
      { angle: 222, size: 1.3 },
      { angle: 48, size: 1 },
    ],
    seconds: 90,
    reverse: false,
  },
  {
    id: 'inner',
    radius: 48,
    stars: [
      { angle: 32, size: 5 },
      { angle: 212, size: 5 },
    ],
    dots: [
      { angle: 100, size: 1 },
      { angle: 300, size: 1.2 },
    ],
    seconds: 70,
    reverse: true,
  },
];
const HALO_SPARKLES = [
  { x: 23, y: 28, size: 6 },
  { x: 117, y: 26, size: 4.5 },
  { x: 18, y: 107, size: 4 },
  { x: 122, y: 110, size: 6 },
  { x: 114, y: 66, size: 3 },
];

const turn = css.keyframes({
  from: { transform: [{ rotate: '0deg' }] },
  to: { transform: [{ rotate: '360deg' }] },
});
const turnBack = css.keyframes({
  from: { transform: [{ rotate: '0deg' }] },
  to: { transform: [{ rotate: '-360deg' }] },
});
const twinkle = css.keyframes({
  '0%': { opacity: 1 },
  '50%': { opacity: 0.3 },
  '100%': { opacity: 1 },
});

const onRing = (radius: number, angle: number) => {
  const radians = (angle * Math.PI) / 180;
  return [HALO_CENTRE + radius * Math.cos(radians), HALO_CENTRE + radius * Math.sin(radians)];
};

const star = (x: number, y: number, size: number) =>
  `translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`;

/** Two rings of stars turning slowly against each other, and a few sparkles. */
export function PreviewHalo({ size }: { size: number }) {
  const reduceMotion = useReducedMotion();
  // inset: -8.333%, over a 140-unit box
  const box = size * (140 / 120);
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: -size / 12, top: -size / 12, width: box, height: box }}>
      {HALO_RINGS.map((ring) => (
        <Animated.View
          key={ring.id}
          style={[
            StyleSheet.absoluteFill,
            !reduceMotion && {
              animationName: ring.reverse ? turnBack : turn,
              animationDuration: `${ring.seconds}s`,
              animationIterationCount: 'infinite',
              animationTimingFunction: 'linear',
            },
          ]}>
          <Svg width={box} height={box} viewBox="0 0 140 140">
            <Circle
              cx={HALO_CENTRE}
              cy={HALO_CENTRE}
              r={ring.radius}
              fill="none"
              stroke={AC.haloLine}
              strokeWidth={0.45}
            />
            {ring.dots.map(({ angle, size: dot }) => {
              const [x, y] = onRing(ring.radius, angle);
              return <Circle key={angle} cx={x} cy={y} r={dot} fill={AC.haloStar} />;
            })}
            {ring.stars.map(({ angle, size: starSize }) => {
              const [x, y] = onRing(ring.radius, angle);
              return (
                <Path
                  key={angle}
                  d={STAR_PATH}
                  fill={AC.haloStar}
                  transform={star(x, y, starSize)}
                />
              );
            })}
          </Svg>
        </Animated.View>
      ))}
      {HALO_SPARKLES.map(({ x, y, size: sparkle }, index) => (
        <Animated.View
          key={`${x}-${y}`}
          style={[
            StyleSheet.absoluteFill,
            !reduceMotion && {
              animationName: twinkle,
              animationDuration: '4s',
              animationDelay: `${index * -1.3}s`,
              animationIterationCount: 'infinite',
              animationTimingFunction: 'ease-in-out',
            },
          ]}>
          <Svg width={box} height={box} viewBox="0 0 140 140">
            <G>
              <Path d={STAR_PATH} fill={AC.haloStar} transform={star(x, y, sparkle)} />
            </G>
          </Svg>
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  corner: { position: 'absolute', top: 5 },
});
