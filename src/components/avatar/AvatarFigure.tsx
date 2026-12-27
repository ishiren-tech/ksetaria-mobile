import {
  Canvas,
  Group,
  Image as SkiaImage,
  ImageShader,
  Rect,
  Shader,
  Skia,
  type SkImage,
} from '@shopify/react-native-skia';
import { Asset } from 'expo-asset';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  Easing,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { AVATAR_CATALOG } from '@/lib/avatar/catalog';
import {
  getColorEntry,
  getOption,
  getPart,
  getSelectedIds,
  normalizeAvatar,
  type Avatar,
  type AvatarCatalog,
  type AvatarLayer,
} from '@/lib/avatar/model';

/*
 * An avatar, drawn layer by layer from its choices, after ksetaria-web's
 * engines/avatar/AvatarRenderer. Each tinted layer goes through the web's
 * recolouring: the sprite turned to greys levelled so its base colour sits at
 * mid-grey, hard-light blended over the chosen colour (the base becomes that
 * colour exactly, lighter and darker areas stay lighter and darker), shaded,
 * and cut back to the sprite's own shape. The web does it with SVG filters;
 * here a Skia shader does the same sums per pixel.
 *
 * When `dressed`, it wears its outfit; the creator's choices are shown without.
 *
 * When `animated`, the figure breathes and its eyes blink, as on the web. A
 * look is shown whole: a spinner (with `loader`) until every sprite it uses is
 * in.
 */

const CATALOG = AVATAR_CATALOG;

// --- Sprites ---------------------------------------------------------------------------

const images = new Map<number, SkImage | null>();
const loading = new Map<number, Promise<void>>();

function loadSprite(module: number) {
  if (images.has(module)) return Promise.resolve();
  let pending = loading.get(module);
  if (!pending) {
    pending = (async () => {
      try {
        const [asset] = await Asset.loadAsync(module);
        const data = await Skia.Data.fromURI(asset.localUri ?? asset.uri);
        images.set(module, Skia.Image.MakeImageFromEncoded(data));
      } catch {
        // A sprite that fails leaves its layer empty.
        images.set(module, null);
      } finally {
        loading.delete(module);
      }
    })();
    loading.set(module, pending);
  }
  return pending;
}

/** Every sprite an avatar draws, so they can be loaded before it shows. */
function avatarSprites(catalog: AvatarCatalog, avatar: Avatar) {
  const modules = new Set<number>();
  for (const layer of catalog.layers) {
    for (const optionId of getSelectedIds(avatar, layer.part)) {
      const sprite = getOption(catalog, layer.part, optionId)?.sprites[layer.slot ?? 'main'];
      if (sprite) modules.add(sprite);
    }
  }
  return [...modules];
}

/** Starts loading sprites ahead of a figure that will need them. */
export function preloadAvatarSprites(avatar: unknown) {
  const look = normalizeAvatar(CATALOG, avatar);
  return Promise.all(avatarSprites(CATALOG, look).map(loadSprite));
}

function useSpritesLoaded(modules: number[]) {
  const key = modules.join('|');
  const [loadedKey, setLoadedKey] = useState<string | null>(() =>
    modules.every((module) => images.has(module)) ? key : null
  );
  useEffect(() => {
    let cancelled = false;
    void Promise.all(modules.map(loadSprite)).then(() => {
      if (!cancelled) setLoadedKey(key);
    });
    return () => {
      cancelled = true;
    };
    // `key` stands for the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return loadedKey === key;
}

// --- Recolouring -------------------------------------------------------------------------

const TINT = Skia.RuntimeEffect.Make(`
uniform shader image;
uniform float3 tint;
uniform float slope;
uniform float darkest;
uniform float3 shade;

half4 main(float2 xy) {
  half4 c = image.eval(xy);
  if (c.a <= 0.0) return half4(0.0);
  float3 rgb = c.rgb / c.a;
  float g = clamp(dot(rgb, float3(0.2126, 0.7152, 0.0722)) * slope, 0.0, 1.0);
  if (darkest >= 0.0 && g < 0.5) g = darkest * 0.5 + g * (1.0 - darkest);
  float3 blended = g <= 0.5 ? tint * (2.0 * g) : tint + (2.0 * g - 1.0) * (1.0 - tint);
  blended = clamp(blended * shade, 0.0, 1.0);
  return half4(half3(blended) * c.a, c.a);
}
`)!;

function hexToRgb(hex: string) {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((at) => parseInt(value.slice(at, at + 2), 16) / 255);
}

/** How bright a colour reads, weighted as the web's greyscale weighs it. */
function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex);
  return [r, g, b].some(Number.isNaN) ? 1 : 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

type Tint = { tint: number[]; slope: number; darkest: number; shade: number[] };

/** The colour a layer is drawn in, or null when it keeps its sprite's own colours. */
function layerTint(catalog: AvatarCatalog, look: Avatar, layer: AvatarLayer): Tint | null {
  if (layer.tint === false) return null;
  const part = getPart(catalog, layer.part);
  const colorKey = layer.color ?? part?.color;
  const entry = colorKey ? getColorEntry(catalog, colorKey, look.colors[colorKey]) : null;
  if (!part || !entry) return null;
  const base = layer.spriteBase ?? part.spriteBase ?? '#ffffff';
  const shade = layer.shade ?? part.shade ?? 1;
  return {
    tint: hexToRgb(entry.value),
    slope: 0.5 / Math.max(luminance(base), 0.01),
    darkest: layer.darkest ?? -1,
    shade: Array.isArray(shade) ? [...shade] : [shade, shade, shade],
  };
}

// --- Motion ------------------------------------------------------------------------------

/** avatar.css avatar-figure-blink: open, a quick shut at 94-99%, open again. */
function blinkScale(progress: number) {
  'worklet';
  const ease = (t: number) => t * t * (3 - 2 * t);
  if (progress < 0.94) return 1;
  if (progress < 0.965) return 1 - 0.9 * ease((progress - 0.94) / 0.025);
  if (progress < 0.99) return 0.1 + 0.9 * ease((progress - 0.965) / 0.025);
  return 1;
}

// --- The figure --------------------------------------------------------------------------

export function AvatarFigure({
  avatar,
  size,
  framing = 'full',
  dressed = false,
  animated = false,
  backdrop = false,
  loader = false,
  loaderColor = 'rgba(255, 255, 255, 0.75)',
  style,
  accessibilityLabel,
}: {
  avatar: unknown;
  /** Width and height in points; the framing is fitted inside, centred. */
  size: { width: number; height: number };
  framing?: string;
  dressed?: boolean;
  animated?: boolean;
  backdrop?: boolean;
  loader?: boolean;
  loaderColor?: string;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const look = useMemo(() => {
    const whole = normalizeAvatar(CATALOG, avatar);
    return dressed ? whole : { ...whole, parts: { ...whole.parts, outfit: null } };
  }, [avatar, dressed]);
  const sprites = useMemo(() => avatarSprites(CATALOG, look), [look]);
  const loaded = useSpritesLoaded(sprites);
  const reduceMotion = useReducedMotion();
  const moving = animated && !reduceMotion;

  // The breath rises a touch and settles; the blink runs on its own clock.
  const breath = useSharedValue(0);
  const blink = useSharedValue(0);
  useEffect(() => {
    if (!moving) return;
    breath.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
    blink.value = withRepeat(withTiming(1, { duration: 3200, easing: Easing.linear }), -1, false);
  }, [moving, breath, blink]);
  const breathe = useDerivedValue(() => [{ scaleY: 1 + 0.014 * breath.value }]);
  const blinking = useDerivedValue(() => [{ scaleY: blinkScale(blink.value) }]);

  const canvasSize = CATALOG.canvas.size;
  const [viewX, viewY, viewWidth, viewHeight] =
    CATALOG.canvas.framings[framing] ?? CATALOG.canvas.framings.full;
  const scale = Math.min(size.width / viewWidth, size.height / viewHeight);
  const offsetX = (size.width - viewWidth * scale) / 2 - viewX * scale;
  const offsetY = (size.height - viewHeight * scale) / 2 - viewY * scale;
  const group = CATALOG.groups[0];

  return (
    <View
      style={[{ width: size.width, height: size.height }, style]}
      accessible={Boolean(accessibilityLabel)}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}>
      {loaded ? (
        <Canvas style={{ width: size.width, height: size.height }}>
          {backdrop ? (
            <Rect x={0} y={0} width={size.width} height={size.height} color="#c7d2fe" />
          ) : null}
          <Group transform={[{ translateX: offsetX }, { translateY: offsetY }, { scale }]}>
            <Group
              origin={{
                x: group.motionOrigin?.[0] ?? 60,
                y: group.motionOrigin?.[1] ?? canvasSize,
              }}
              transform={moving ? breathe : undefined}>
              {CATALOG.layers.map((layer) => {
                const tint = layerTint(CATALOG, look, layer);
                const drawn = getSelectedIds(look, layer.part).map((optionId) => {
                  const module = getOption(CATALOG, layer.part, optionId)?.sprites[
                    layer.slot ?? 'main'
                  ];
                  const image = module ? images.get(module) : null;
                  if (!image) return null;
                  return tint ? (
                    <Rect key={optionId} x={0} y={0} width={canvasSize} height={canvasSize}>
                      <Shader source={TINT} uniforms={tint}>
                        <ImageShader
                          image={image}
                          fit="fill"
                          rect={{ x: 0, y: 0, width: canvasSize, height: canvasSize }}
                        />
                      </Shader>
                    </Rect>
                  ) : (
                    <SkiaImage
                      key={optionId}
                      image={image}
                      x={0}
                      y={0}
                      width={canvasSize}
                      height={canvasSize}
                      fit="fill"
                    />
                  );
                });
                const key = `${layer.part}-${layer.slot ?? 'main'}`;
                return layer.motion === 'blink' && moving ? (
                  <Group
                    key={key}
                    origin={{ x: layer.motionOrigin?.[0] ?? 60, y: layer.motionOrigin?.[1] ?? 60 }}
                    transform={blinking}>
                    {drawn}
                  </Group>
                ) : (
                  <Group key={key}>{drawn}</Group>
                );
              })}
            </Group>
          </Group>
        </Canvas>
      ) : loader ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={loaderColor} />
        </View>
      ) : null}
    </View>
  );
}
