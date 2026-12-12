import {
  AlphaType,
  ColorType,
  Skia,
  type SkCanvas,
  type SkImage,
} from '@shopify/react-native-skia';

/*
 * The cut-out engine the familiars are drawn with, from ksetaria-web's
 * components/familiar/engine (easing.js, timeline.js, rig.js,
 * animationLayer.js). The maths is the web's, unchanged; drawing goes
 * through a Skia canvas instead of a 2D one, and the alpha masks used for
 * tapping the art are read from Skia images.
 */

// --- Easing -------------------------------------------------------------------------
// A key's ease shapes the segment from it to the next key:
//   'hold'            keep this key's value until the next key
//   'linear'          straight line to the next key
//   [x1, y1, x2, y2]  CSS-style cubic bezier

export const HOLD = 'hold';
export const LINEAR = 'linear';

export type EaseFn = (progress: number) => number;
export type Ease = typeof HOLD | typeof LINEAR | readonly [number, number, number, number] | EaseFn;

const NEWTON_ITERATIONS = 6;
const SUBDIVISION_ITERATIONS = 14;
const EPSILON = 1e-6;

export function cubicBezier(x1: number, y1: number, x2: number, y2: number): EaseFn {
  const ax = 3 * x1 - 3 * x2 + 1;
  const bx = 3 * x2 - 6 * x1;
  const cx = 3 * x1;
  const ay = 3 * y1 - 3 * y2 + 1;
  const by = 3 * y2 - 6 * y1;
  const cy = 3 * y1;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  const solve = (x: number) => {
    let t = x;
    for (let index = 0; index < NEWTON_ITERATIONS; index += 1) {
      const error = sampleX(t) - x;
      const slope = slopeX(t);
      if (Math.abs(error) < EPSILON) return t;
      if (Math.abs(slope) < EPSILON) break;
      t -= error / slope;
    }
    let low = 0;
    let high = 1;
    t = x;
    for (let index = 0; index < SUBDIVISION_ITERATIONS; index += 1) {
      const value = sampleX(t);
      if (Math.abs(value - x) < EPSILON) break;
      if (value < x) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return t;
  };

  return (x) => (x <= 0 ? 0 : x >= 1 ? 1 : sampleY(solve(x)));
}

export function resolveEase(ease: Ease | undefined | null): EaseFn | typeof HOLD {
  if (ease === HOLD || ease === undefined || ease === null) return HOLD;
  if (ease === LINEAR) return (x) => x;
  if (Array.isArray(ease)) {
    const [x1, y1, x2, y2] = ease as readonly number[];
    return cubicBezier(x1, y1, x2, y2);
  }
  if (typeof ease === 'function') return ease;
  throw new Error(`Unknown ease: ${String(ease)}`);
}

export const EASE_IN_OUT = cubicBezier(0.42, 0, 0.58, 1);

// --- Timelines ----------------------------------------------------------------------

export type Property = 'x' | 'y' | 'rotation' | 'scaleX' | 'scaleY' | 'opacity';
export type KeyDefinition = readonly [number, number, Ease?] | readonly unknown[];
export type AnimationDefinition = {
  name?: string;
  duration: number;
  fps?: number;
  loop?: boolean;
  tracks: readonly { node: string; property: string; keys: readonly KeyDefinition[] }[];
};

type Key = { frame: number; value: number; ease: EaseFn | typeof HOLD };
type Track = { node: string; property: Property; keys: Key[] };

export type Animation = {
  name?: string;
  fps: number;
  frames: number;
  duration: number;
  loop: boolean;
  tracks: Track[];
};

const DEFAULT_FPS = 60;

export function createAnimation(definition: AnimationDefinition): Animation {
  const fps = definition.fps || DEFAULT_FPS;
  return {
    name: definition.name,
    fps,
    frames: definition.duration,
    duration: definition.duration / fps,
    loop: Boolean(definition.loop),
    tracks: definition.tracks.map(({ node, property, keys }) => ({
      node,
      property: property as Property,
      keys: keys.map((key) => {
        const [frame, value, ease] = key as [number, number, Ease?];
        return { frame, value, ease: resolveEase(ease) };
      }),
    })),
  };
}

export function sampleKeys(keys: Key[], frame: number) {
  if (frame <= keys[0].frame) return keys[0].value;
  const last = keys[keys.length - 1];
  if (frame >= last.frame) return last.value;
  let index = 0;
  while (index < keys.length - 2 && keys[index + 1].frame <= frame) index += 1;
  const from = keys[index];
  const to = keys[index + 1];
  if (from.ease === HOLD) return from.value;
  const progress = (frame - from.frame) / (to.frame - from.frame);
  return from.value + (to.value - from.value) * from.ease(progress);
}

export function animationFrame(animation: Animation, time: number) {
  const frame = time * animation.fps;
  if (animation.loop) return ((frame % animation.frames) + animation.frames) % animation.frames;
  return Math.min(Math.max(frame, 0), animation.frames);
}

export function isAnimationDone(animation: Animation, time: number) {
  return !animation.loop && time * animation.fps >= animation.frames;
}

export function sampleAnimation(
  animation: Animation,
  time: number,
  visit: (node: string, property: Property, value: number) => void
) {
  const frame = animationFrame(animation, time);
  for (const track of animation.tracks)
    visit(track.node, track.property, sampleKeys(track.keys, frame));
}

export function applyAnimation(rig: Rig, animation: Animation, time: number) {
  sampleAnimation(animation, time, (node, property, value) => rig.set(node, property, value));
}

// --- Rig ----------------------------------------------------------------------------
// A tree of nodes, each with a transform and an opacity, some carrying an
// image drawn centred on it. Children inherit their parent's transform and
// opacity. Transforms compose as translate, rotate, scale; rotation is
// clockwise on screen.

export type Matrix = readonly [number, number, number, number, number, number];

export type NodeDefinition = {
  name: string;
  x?: number;
  y?: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  opacity?: number;
  image?: string;
  children?: readonly NodeDefinition[];
};

/**
 * A loaded image, and how many rig pixels each of its pixels covers: the app
 * ships the art at half size, so it is drawn at twice its own.
 */
export type RigImage = { image: SkImage; width: number; height: number; scale: number };

type RigNode = Record<Property, number> & {
  name: string;
  parent: RigNode | null;
  children: RigNode[];
  world: Matrix;
  renderOpacity: number;
  setup: Record<Property, number>;
  image?: RigImage;
};

const PROPERTIES: Property[] = ['x', 'y', 'rotation', 'scaleX', 'scaleY', 'opacity'];
const DEFAULTS: Record<Property, number> = {
  x: 0,
  y: 0,
  rotation: 0,
  scaleX: 1,
  scaleY: 1,
  opacity: 1,
};
const INVISIBLE = 0.001;

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function transformPoint(m: Matrix, x: number, y: number) {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

export function invert(m: Matrix): Matrix | null {
  const determinant = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(determinant) < 1e-12) return null;
  return [
    m[3] / determinant,
    -m[1] / determinant,
    -m[2] / determinant,
    m[0] / determinant,
    (m[2] * m[5] - m[3] * m[4]) / determinant,
    (m[1] * m[4] - m[0] * m[5]) / determinant,
  ];
}

/** An affine matrix as the 3x3 Skia takes, row by row. */
export function toSkiaMatrix(m: Matrix) {
  return [m[0], m[2], m[4], m[1], m[3], m[5], 0, 0, 1];
}

// Tapping reads each image's alpha, sampled every MASK_STEP pixels, built
// the first time the image is tested.
const MASK_STEP = 2;
type AlphaMask = { width: number; height: number; alpha: Uint8Array };
const alphaMasks = new WeakMap<SkImage, AlphaMask | null>();

function getAlphaMask(rigImage: RigImage): AlphaMask | null {
  if (alphaMasks.has(rigImage.image)) return alphaMasks.get(rigImage.image) ?? null;
  const { image } = rigImage;
  const width = image.width();
  const height = image.height();
  const pixels = image.readPixels(0, 0, {
    width,
    height,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Unpremul,
  });
  let mask: AlphaMask | null = null;
  if (pixels instanceof Uint8Array) {
    const maskWidth = Math.ceil(width / MASK_STEP);
    const maskHeight = Math.ceil(height / MASK_STEP);
    const alpha = new Uint8Array(maskWidth * maskHeight);
    for (let row = 0; row < maskHeight; row += 1) {
      for (let column = 0; column < maskWidth; column += 1) {
        alpha[row * maskWidth + column] =
          pixels[(row * MASK_STEP * width + column * MASK_STEP) * 4 + 3];
      }
    }
    mask = { width: maskWidth, height: maskHeight, alpha };
  }
  alphaMasks.set(image, mask);
  return mask;
}

function localMatrix(node: RigNode): Matrix {
  const cos = Math.cos(node.rotation);
  const sin = Math.sin(node.rotation);
  return [
    cos * node.scaleX,
    sin * node.scaleX,
    -sin * node.scaleY,
    cos * node.scaleY,
    node.x,
    node.y,
  ];
}

export class Rig {
  nodes = new Map<string, RigNode>();
  paintOrder: RigNode[] = [];
  root: RigNode;
  private paint = Skia.Paint();

  constructor(tree: NodeDefinition, images: Record<string, RigImage>) {
    this.root = this.build(tree, null, images);
  }

  private build(
    definition: NodeDefinition,
    parent: RigNode | null,
    images: Record<string, RigImage>
  ) {
    if (this.nodes.has(definition.name)) throw new Error(`Duplicate rig node: ${definition.name}`);
    const node = {
      name: definition.name,
      parent,
      children: [],
      world: IDENTITY,
      renderOpacity: 1,
    } as unknown as RigNode;
    for (const property of PROPERTIES) node[property] = definition[property] ?? DEFAULTS[property];
    node.setup = Object.fromEntries(
      PROPERTIES.map((property) => [property, node[property]])
    ) as Record<Property, number>;
    if (definition.image) {
      node.image = images[definition.image];
      if (!node.image) throw new Error(`Missing rig image: ${definition.image}`);
    }
    this.nodes.set(node.name, node);
    this.paintOrder.push(node);
    node.children = (definition.children ?? []).map((child) => this.build(child, node, images));
    return node;
  }

  node(name: string) {
    const node = this.nodes.get(name);
    if (!node) throw new Error(`Unknown rig node: ${name}`);
    return node;
  }

  get(name: string, property: Property) {
    return this.node(name)[property];
  }

  set(name: string, property: Property, value: number) {
    this.node(name)[property] = value;
  }

  update() {
    for (const node of this.paintOrder) {
      const parentWorld = node.parent ? node.parent.world : IDENTITY;
      const parentOpacity = node.parent ? node.parent.renderOpacity : 1;
      node.world = multiply(parentWorld, localMatrix(node));
      node.renderOpacity = parentOpacity * node.opacity;
    }
  }

  worldPoint(name: string, x = 0, y = 0) {
    return transformPoint(this.node(name).world, x, y);
  }

  /** The topmost drawn image under a point in rig space, where it is solid enough. */
  hitTest(x: number, y: number, { minAlpha = 128, minOpacity = 0.5 } = {}) {
    for (let index = this.paintOrder.length - 1; index >= 0; index -= 1) {
      const node = this.paintOrder[index];
      if (!node.image || node.renderOpacity < minOpacity) continue;
      const inverse = invert(node.world);
      if (!inverse) continue;
      const local = transformPoint(inverse, x, y);
      const { width, height, scale } = node.image;
      // In the image's own pixels.
      const imageX = (local.x + (width * scale) / 2) / scale;
      const imageY = (local.y + (height * scale) / 2) / scale;
      if (imageX < 0 || imageY < 0 || imageX >= width || imageY >= height) continue;
      const mask = getAlphaMask(node.image);
      if (!mask) continue;
      const alpha =
        mask.alpha[Math.floor(imageY / MASK_STEP) * mask.width + Math.floor(imageX / MASK_STEP)];
      if (alpha >= minAlpha) return node.name;
    }
    return null;
  }

  /** Draws the rig with `view` mapping rig space onto the canvas. */
  draw(canvas: SkCanvas, view: Matrix) {
    for (const node of this.paintOrder) {
      if (!node.image || node.renderOpacity <= INVISIBLE) continue;
      const { image, width, height, scale } = node.image;
      canvas.save();
      canvas.concat(toSkiaMatrix(multiply(view, node.world)));
      canvas.scale(scale, scale);
      this.paint.setAlphaf(Math.min(1, node.renderOpacity));
      canvas.drawImage(image, -width / 2, -height / 2, this.paint);
      canvas.restore();
    }
  }
}

// --- Animation layer ----------------------------------------------------------------
// Plays one animation at a time onto a rig and cross-fades between them.
// Interrupting a cross-fade starts the next from wherever things stand, so a
// quick change of mind never snaps.

const keyOf = (node: string, property: Property) => `${node}\u0000${property}`;
const splitKey = (key: string) => key.split('\u0000') as [string, Property];

type Playing = { animation: Animation; time: number };

export class AnimationLayer {
  private current: Playing | null = null;
  private from: Playing | { pose: Map<string, number> } | null = null;
  private fallback: Map<string, number> | null = null;
  private mix: { elapsed: number; duration: number; ease: EaseFn } | null = null;
  private applied = new Map<string, number>();

  constructor(private rig: Rig) {}

  get animation() {
    return this.current ? this.current.animation : null;
  }

  play(animation: Animation, { duration = 0, ease = (x: number) => x } = {}) {
    if (duration > 0 && this.current) {
      this.from = this.mix ? { pose: new Map(this.applied) } : { ...this.current };
      this.fallback = new Map();
      for (const track of animation.tracks) {
        this.fallback.set(
          keyOf(track.node, track.property),
          this.rig.get(track.node, track.property)
        );
      }
      this.mix = { elapsed: 0, duration, ease };
    } else {
      this.from = null;
      this.mix = null;
    }
    this.current = { animation, time: 0 };
  }

  isDone() {
    return Boolean(this.current) && isAnimationDone(this.current!.animation, this.current!.time);
  }

  update(delta: number) {
    if (!this.current) return;
    this.current.time += delta;

    const target = new Map<string, number>();
    sampleAnimation(this.current.animation, this.current.time, (node, property, value) => {
      target.set(keyOf(node, property), value);
    });

    if (this.mix && this.from) {
      this.mix.elapsed += delta;
      const progress = Math.min(1, this.mix.elapsed / this.mix.duration);
      const weight = this.mix.ease(progress);

      let source: Map<string, number>;
      if ('pose' in this.from) {
        source = this.from.pose;
      } else {
        const from = this.from;
        from.time += delta;
        source = new Map();
        sampleAnimation(from.animation, from.time, (node, property, value) => {
          source.set(keyOf(node, property), value);
        });
      }

      for (const [key, value] of target) {
        const start = source.has(key) ? source.get(key) : this.fallback?.get(key);
        target.set(key, start === undefined ? value : start + (value - start) * weight);
      }
      for (const [key, value] of source) if (!target.has(key)) target.set(key, value);

      if (progress >= 1) {
        this.mix = null;
        this.from = null;
        this.fallback = null;
      }
    }

    for (const [key, value] of target) {
      const [node, property] = splitKey(key);
      this.rig.set(node, property, value);
    }
    this.applied = target;
  }
}
