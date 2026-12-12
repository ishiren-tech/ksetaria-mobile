import { BlendMode, Skia, TileMode, type SkCanvas } from '@shopify/react-native-skia';
import { Asset } from 'expo-asset';

import {
  AnimationLayer,
  EASE_IN_OUT,
  Rig,
  applyAnimation,
  createAnimation,
  type Animation,
  type Matrix,
  type NodeDefinition,
  type RigImage,
} from './engine';
import { QURINOA_ANIMATIONS, QURINOA_RIG } from './qurinoaRig';

/*
 * Qurinoa, the familiar, from ksetaria-web's wwwroot/familiars/qurinoa/
 * qurinoa.js and data/qurinoa.js: where rig space lands in her spot, the slow
 * path she wanders, her gaze, the motes drifting off her, and the character
 * itself, blinking and changing expression. Her art ships at half size
 * (assets/familiars/qurinoa/sprites) and is drawn at twice its own.
 */

// --- Settings (data/qurinoa.js) -------------------------------------------------------

export const QURINOA_ID = 'lhQd08fi2vRxVOKbjEjq';

export const QURINOA_EXPRESSION = {
  IDLE: 'idle',
  TALK: 'talk',
  SMILE: 'smile',
  LAUGH: 'laugh',
  THINKING: 'thinking',
  DISAPPOINTED: 'disappointed',
  SURPRISED: 'surprised',
  SURPRISED_TALK: 'surprisedTalk',
  HURT: 'hurt',
} as const;
export type QurinoaExpression = (typeof QURINOA_EXPRESSION)[keyof typeof QURINOA_EXPRESSION];

/** What the app asks of her: resting, waiting on a reply, saying something, and taps. */
export const QURINOA_PRESENTATION = {
  name: 'Qurinoa',
  expressions: {
    idle: QURINOA_EXPRESSION.IDLE,
    busy: QURINOA_EXPRESSION.THINKING,
    speak: QURINOA_EXPRESSION.TALK,
  },
  speaking: { msPerCharacter: 60, minMs: 1500, maxMs: 8000 },
  /**
   * The face a line opens with, held for `faceMs`, by the expression it is said
   * with; then she talks the rest. A normal line is talked from the start.
   */
  lineFaces: {
    faceMs: 1400,
    smile: QURINOA_EXPRESSION.SMILE,
    surprised: QURINOA_EXPRESSION.SURPRISED,
    hurt: QURINOA_EXPRESSION.HURT,
  },
  /** How she talks a line said with an expression, if not with her usual talk. */
  lineTalk: {
    surprised: QURINOA_EXPRESSION.SURPRISED_TALK,
  },
  reactions: {
    click: { expression: QURINOA_EXPRESSION.HURT, recoverMs: 1600 },
    sulk: { afterClicks: 5, expression: QURINOA_EXPRESSION.DISAPPOINTED, ms: 4000 },
  },
} as const;

const GAZE_HOLD_EXPRESSIONS = new Set<string>([QURINOA_EXPRESSION.HURT]);
const GAZE_FORWARD_EXPRESSIONS = new Set<string>([
  QURINOA_EXPRESSION.THINKING,
  QURINOA_EXPRESSION.TALK,
  QURINOA_EXPRESSION.SURPRISED_TALK,
]);
const EXPRESSION_FADE_MS = 280;
const EXPRESSION_FADE_OVERRIDES_MS: Record<string, number> = { [QURINOA_EXPRESSION.HURT]: 60 };

/** How much of rig space her spot frames, centred this far above the canvas centre. */
const FRAME = { width: 1500, height: 1860, centerY: -160 };
export const QURINOA_BODY_RADIUS = 555;
const WANDER_X_PX = 222;
const WANDER_Y_PX = 83;
const WANDER_LEAN_DEG = 2;
const GAZE_EASE_RATE = 9;
const PARTICLE_MAX = 70;
const PARTICLES_PER_SECOND = 15;
const PARTICLE_COLORS = ['#c8f6ff', '#ffffff', '#f7cdff', '#aecbff'];

// --- Scene mapping and wander --------------------------------------------------------

/** Where rig space lands in a scene box: the frame, scaled to fit and centred. */
export function getQurinoaSceneMapping(sceneWidth: number, sceneHeight: number) {
  const scale = Math.min(sceneWidth / FRAME.width, sceneHeight / FRAME.height);
  return { scale, originX: sceneWidth / 2, originY: sceneHeight / 2 - FRAME.centerY * scale };
}

// Sines whose periods share no common beat, so the loop never visibly repeats.
const WANDER_X: [number, number, number][] = [
  [0.65, 13000, 0],
  [0.35, 7700, 1.9],
];
const WANDER_Y: [number, number, number][] = [
  [0.6, 9100, 0.8],
  [0.4, 5300, 2.6],
];
const sumSines = (terms: [number, number, number][], now: number) =>
  terms.reduce(
    (sum, [weight, period, offset]) =>
      sum + weight * Math.sin((now / period) * Math.PI * 2 + offset),
    0
  );
const sidewaysSpeed = (now: number) => {
  const speed = WANDER_X.reduce(
    (sum, [weight, period, offset]) =>
      sum + (weight / period) * Math.cos((now / period) * Math.PI * 2 + offset),
    0
  );
  const fastest = WANDER_X.reduce((sum, [weight, period]) => sum + weight / period, 0);
  return speed / fastest;
};

function getQurinoaWander(now: number) {
  return {
    x: WANDER_X_PX * sumSines(WANDER_X, now),
    y: WANDER_Y_PX * sumSines(WANDER_Y, now),
    lean: ((WANDER_LEAN_DEG * Math.PI) / 180) * sidewaysSpeed(now),
  };
}

// --- Gaze ----------------------------------------------------------------------------
// Turning the body sphere toward lookX / lookY (-1..1): face features ride
// circles of the sphere and foreshorten; ears are rods rooted near the top
// front of the head.

const SPHERE_RADIUS = 555;
const SPHERE_CENTRE_Y = 70;
const MAX_YAW = (18 * Math.PI) / 180;
const MAX_PITCH = (15 * Math.PI) / 180;
const FEATURES = ['leftEye', 'rightEye', 'mouth', 'leftBlushAnchor', 'rightBlushAnchor'];
const EARS = [
  { gaze: 'leftEarGaze', pivot: 'leftEarPivot', rootDepth: 260, rod: [-140, -463, -60] },
  { gaze: 'rightEarGaze', pivot: 'rightEarPivot', rootDepth: 260, rod: [140, -463, -60] },
];
const soften = (scale: number) => (scale > 1 ? Math.min(1.1, 1 + (scale - 1) * 0.5) : scale);

function createQurinoaGaze(rig: Rig) {
  const features = FEATURES.map((name) => {
    const { x, y: rigY } = rig.node(name).setup;
    const y = rigY - SPHERE_CENTRE_Y;
    const yawRadius = Math.sqrt(SPHERE_RADIUS ** 2 - y ** 2);
    const pitchRadius = Math.sqrt(SPHERE_RADIUS ** 2 - x ** 2);
    return {
      name,
      yawRadius,
      yawRest: Math.asin(x / yawRadius),
      pitchRadius,
      pitchRest: Math.asin(y / pitchRadius),
    };
  });

  const ears = EARS.map(({ gaze, pivot, rootDepth, rod }) => {
    const { x: rootX, y: rootRigY } = rig.node(pivot).setup;
    const [rodX, rodY, rodZ] = rod;
    return {
      gaze,
      rootX,
      rootY: rootRigY - SPHERE_CENTRE_Y,
      rootDepth,
      rodX,
      rodY,
      rodZ,
      restTilt: Math.atan2(rodX, -rodY),
      restLength: Math.hypot(rodX, rodY),
    };
  });

  return function applyGaze(lookX: number, lookY: number) {
    const yaw = lookX * MAX_YAW;
    const pitch = lookY * MAX_PITCH;
    for (const feature of features) {
      const node = rig.node(feature.name);
      const across = feature.yawRest + yaw;
      const down = feature.pitchRest + pitch;
      node.x = feature.yawRadius * Math.sin(across);
      node.scaleX = soften(Math.cos(across) / Math.cos(feature.yawRest));
      node.y = feature.pitchRadius * Math.sin(down) + SPHERE_CENTRE_Y;
      node.scaleY = soften(Math.cos(down) / Math.cos(feature.pitchRest));
    }
    const cosYaw = Math.cos(yaw);
    const sinYaw = Math.sin(yaw);
    const cosPitch = Math.cos(pitch);
    const sinPitch = Math.sin(pitch);
    for (const ear of ears) {
      const node = rig.node(ear.gaze);
      const turnedRodX = ear.rodX * cosYaw + ear.rodZ * sinYaw;
      const turnedRodY = ear.rodY * cosPitch + ear.rodZ * sinPitch;
      node.x = ear.rootX * cosYaw + ear.rootDepth * sinYaw - ear.rootX;
      node.rotation = Math.atan2(turnedRodX, -ear.rodY) - ear.restTilt;
      node.scaleX = cosYaw;
      node.y = ear.rootY * cosPitch + ear.rootDepth * sinPitch - ear.rootY;
      node.scaleY = Math.hypot(ear.rodX, turnedRodY) / ear.restLength;
    }
  };
}

// --- Particles -----------------------------------------------------------------------
// Motes drifting off her body, in body radii from its centre, so the halo
// travels with her and keeps its proportions at any size.

const REACH = 1.3;
const REACH_FADE = 0.15;
const randomBetween = (min: number, max: number) => min + Math.random() * (max - min);

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  age: number;
  sway: number;
  phase: number;
  color: number;
};

/** A small hot core in a wide faint halo, as the web's glow sprite. */
function glowShader(color: string) {
  return Skia.Shader.MakeRadialGradient(
    { x: 0, y: 0 },
    1,
    [
      Skia.Color('#ffffff'),
      Skia.Color('#ffffff'),
      Skia.Color(color),
      Skia.Color(`${color}40`),
      Skia.Color(`${color}00`),
    ],
    [0, 0.1, 0.2, 0.42, 1],
    TileMode.Clamp
  );
}

export class QurinoaParticles {
  private particles: Particle[] = [];
  private spawnDebt = 0;
  private paints = PARTICLE_COLORS.map((color) => {
    const paint = Skia.Paint();
    paint.setShader(glowShader(color));
    paint.setBlendMode(BlendMode.Plus);
    return paint;
  });

  private spawn() {
    const angle = Math.random() * Math.PI * 2;
    const start = randomBetween(0.8, 0.98);
    const speed = randomBetween(0.05, 0.14);
    this.particles.push({
      x: Math.cos(angle) * start,
      y: Math.sin(angle) * start,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - randomBetween(0.04, 0.1),
      size: Math.random() < 0.15 ? randomBetween(0.04, 0.055) : randomBetween(0.015, 0.032),
      life: randomBetween(1.8, 3.2),
      age: 0,
      sway: randomBetween(0.6, 1.6),
      phase: Math.random() * Math.PI * 2,
      color: Math.floor(Math.random() * PARTICLE_COLORS.length),
    });
  }

  update(delta: number) {
    this.spawnDebt += delta * PARTICLES_PER_SECOND;
    while (this.spawnDebt >= 1 && this.particles.length < PARTICLE_MAX) {
      this.spawn();
      this.spawnDebt -= 1;
    }
    this.spawnDebt = Math.min(this.spawnDebt, 1);
    for (let index = this.particles.length - 1; index >= 0; index -= 1) {
      const particle = this.particles[index];
      particle.age += delta;
      particle.vx *= 1 - delta * 0.35;
      particle.vy *= 1 - delta * 0.2;
      particle.x +=
        (particle.vx + Math.sin(particle.age * particle.sway * 2 + particle.phase) * 0.03) * delta;
      particle.y += particle.vy * delta;
      if (particle.age >= particle.life || Math.hypot(particle.x, particle.y) >= REACH) {
        this.particles.splice(index, 1);
      }
    }
  }

  /** Draws the motes round a body centred at (x, y) with this radius, in canvas pixels. */
  draw(canvas: SkCanvas, x: number, y: number, radius: number) {
    for (const particle of this.particles) {
      const progress = particle.age / particle.life;
      const fadeIn = Math.min(1, progress / 0.15);
      const fadeOut = Math.min(1, (1 - progress) / 0.45);
      const fadeReach = Math.min(1, (REACH - Math.hypot(particle.x, particle.y)) / REACH_FADE);
      const twinkle = 0.72 + 0.28 * Math.sin(particle.age * 7 + particle.phase);
      const size = particle.size * radius * (0.7 + 0.5 * Math.sin(progress * Math.PI)) * 4;
      const paint = this.paints[particle.color];
      paint.setAlphaf(Math.max(0, fadeIn * fadeOut * fadeReach * twinkle * 0.95));
      canvas.save();
      canvas.translate(x + particle.x * radius, y + particle.y * radius);
      canvas.scale(size / 2, size / 2);
      canvas.drawCircle(0, 0, 1, paint);
      canvas.restore();
    }
  }
}

// --- Character -----------------------------------------------------------------------

const BLINK_AFTER_WAIT: [string, number][] = [
  ['blink', 3],
  ['doubleBlink', 1],
];
const WAIT_AFTER_BLINK: [string, number][] = [
  ['waitShort', 1],
  ['waitMid', 2],
  ['waitLong', 2],
];
const BLINKS = new Set(['blink', 'doubleBlink']);
/** With motion reduced she holds still halfway up her first bob. */
const STILL_FLOAT_TIME = 52.5 / 60;

function pickWeighted(choices: [string, number][]) {
  const total = choices.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = Math.random() * total;
  for (const [choice, weight] of choices) {
    roll -= weight;
    if (roll < 0) return choice;
  }
  return choices[choices.length - 1][0];
}

// Every image the rig draws, bundled by Metro.
const SPRITES: Record<string, number> = {
  'body.png': require('../../../assets/familiars/qurinoa/sprites/body.png'),
  'left_ear.png': require('../../../assets/familiars/qurinoa/sprites/left_ear.png'),
  'right_ear.png': require('../../../assets/familiars/qurinoa/sprites/right_ear.png'),
  'parts/eyes_close_left.png': require('../../../assets/familiars/qurinoa/sprites/parts/eyes_close_left.png'),
  'parts/eyes_close_right.png': require('../../../assets/familiars/qurinoa/sprites/parts/eyes_close_right.png'),
  'parts/eyes_close_tight_left.png': require('../../../assets/familiars/qurinoa/sprites/parts/eyes_close_tight_left.png'),
  'parts/eyes_close_tight_right.png': require('../../../assets/familiars/qurinoa/sprites/parts/eyes_close_tight_right.png'),
  'parts/eyes_default_left.png': require('../../../assets/familiars/qurinoa/sprites/parts/eyes_default_left.png'),
  'parts/eyes_default_right.png': require('../../../assets/familiars/qurinoa/sprites/parts/eyes_default_right.png'),
  'parts/eyes_disappointed_left.png': require('../../../assets/familiars/qurinoa/sprites/parts/eyes_disappointed_left.png'),
  'parts/eyes_disappointed_right.png': require('../../../assets/familiars/qurinoa/sprites/parts/eyes_disappointed_right.png'),
  'parts/eyes_smile_left.png': require('../../../assets/familiars/qurinoa/sprites/parts/eyes_smile_left.png'),
  'parts/eyes_smile_right.png': require('../../../assets/familiars/qurinoa/sprites/parts/eyes_smile_right.png'),
  'parts/eyes_thinking_left.png': require('../../../assets/familiars/qurinoa/sprites/parts/eyes_thinking_left.png'),
  'parts/eyes_thinking_right.png': require('../../../assets/familiars/qurinoa/sprites/parts/eyes_thinking_right.png'),
  'parts/left_cosmetic.png': require('../../../assets/familiars/qurinoa/sprites/parts/left_cosmetic.png'),
  'parts/right_cosmetic.png': require('../../../assets/familiars/qurinoa/sprites/parts/right_cosmetic.png'),
  'parts/mouth_close.png': require('../../../assets/familiars/qurinoa/sprites/parts/mouth_close.png'),
  'parts/mouth_default.png': require('../../../assets/familiars/qurinoa/sprites/parts/mouth_default.png'),
  'parts/mouth_laugh.png': require('../../../assets/familiars/qurinoa/sprites/parts/mouth_laugh.png'),
  'parts/mouth_open.png': require('../../../assets/familiars/qurinoa/sprites/parts/mouth_open.png'),
  'parts/mouth_wide.png': require('../../../assets/familiars/qurinoa/sprites/parts/mouth_wide.png'),
};

/** The art ships at half the size it was drawn at. */
const SPRITE_SCALE = 2;

function collectImages(node: NodeDefinition, images = new Set<string>()) {
  if (node.image) images.add(node.image);
  for (const child of node.children ?? []) collectImages(child, images);
  return images;
}

let imagesPromise: Promise<Record<string, RigImage>> | null = null;

/** Loads and decodes every image she needs, once per app run. */
export function loadQurinoaImages() {
  if (!imagesPromise) {
    const paths = [...collectImages(QURINOA_RIG)];
    imagesPromise = Promise.all(
      paths.map(async (path) => {
        const [asset] = await Asset.loadAsync(SPRITES[path]);
        const data = await Skia.Data.fromURI(asset.localUri ?? asset.uri);
        const image = Skia.Image.MakeImageFromEncoded(data);
        if (!image) throw new Error(`Could not decode ${path}`);
        return [
          path,
          { image, width: image.width(), height: image.height(), scale: SPRITE_SCALE },
        ] as const;
      })
    )
      .then((entries) => Object.fromEntries(entries))
      .catch((error) => {
        imagesPromise = null;
        throw error;
      });
  }
  return imagesPromise;
}

export class QurinoaCharacter {
  rig: Rig;
  expression: string = QURINOA_EXPRESSION.IDLE;
  private animations: Record<string, Animation>;
  private applyGaze: (x: number, y: number) => void;
  private expressionLayer: AnimationLayer;
  private blinkName = 'waitMid';
  private blinkLayer: AnimationLayer;
  private look = { x: 0, y: 0 };
  private lookTarget = { x: 0, y: 0 };

  constructor(images: Record<string, RigImage>) {
    this.rig = new Rig(QURINOA_RIG, images);
    this.animations = Object.fromEntries(
      Object.entries(QURINOA_ANIMATIONS).map(([name, definition]) => [
        name,
        createAnimation(definition),
      ])
    );
    this.applyGaze = createQurinoaGaze(this.rig);
    this.expressionLayer = new AnimationLayer(this.rig);
    this.expressionLayer.play(this.animations.idle);
    this.blinkLayer = new AnimationLayer(this.rig);
    this.blinkLayer.play(this.animations.waitMid);
  }

  /** Cross-fades to an expression; `replay` restarts the one showing (another flinch). */
  setExpression(expression: string, { immediate = false, replay = false } = {}) {
    const animation = this.animations[expression];
    if (!animation || (expression === this.expression && !replay)) return;
    this.expression = expression;
    const fadeMs = EXPRESSION_FADE_OVERRIDES_MS[expression] ?? EXPRESSION_FADE_MS;
    this.expressionLayer.play(animation, {
      duration: immediate ? 0 : fadeMs / 1000,
      ease: EASE_IN_OUT,
    });
  }

  lookAt(x: number, y: number) {
    this.lookTarget.x = x;
    this.lookTarget.y = y;
  }

  private nextBlink() {
    this.blinkName = BLINKS.has(this.blinkName)
      ? pickWeighted(WAIT_AFTER_BLINK)
      : pickWeighted(BLINK_AFTER_WAIT);
    this.blinkLayer.play(this.animations[this.blinkName]);
  }

  /** Poses her for the clock `now` (ms), `delta` seconds after the last update. */
  update(now: number, delta: number, { still = false } = {}) {
    if (!still) {
      if (this.blinkLayer.isDone()) this.nextBlink();
      this.blinkLayer.update(delta);
    } else {
      this.blinkLayer.update(0);
    }
    this.expressionLayer.update(still ? 0 : delta);

    const float = this.animations.float;
    applyAnimation(this.rig, float, still ? STILL_FLOAT_TIME : (now / 1000) % float.duration);

    const wander = still ? { x: 0, y: 0, lean: 0 } : getQurinoaWander(now);
    this.rig.set('wander', 'x', wander.x);
    this.rig.set('wander', 'y', wander.y);
    this.rig.set('wander', 'rotation', wander.lean);

    if (still) {
      this.look.x = 0;
      this.look.y = 0;
    } else if (!GAZE_HOLD_EXPRESSIONS.has(this.expression)) {
      const faceForward = GAZE_FORWARD_EXPRESSIONS.has(this.expression);
      const targetX = faceForward ? 0 : this.lookTarget.x;
      const targetY = faceForward ? 0 : this.lookTarget.y;
      const ease = 1 - Math.exp(-delta * GAZE_EASE_RATE);
      this.look.x += (targetX - this.look.x) * ease;
      this.look.y += (targetY - this.look.y) * ease;
    }
    this.applyGaze(this.look.x, this.look.y);
    this.rig.update();
  }

  getBodyCenter() {
    return this.rig.worldPoint('bounce', 0, 70);
  }

  getEyeCenter() {
    return this.rig.worldPoint('face', 0, 7);
  }

  hitTest(x: number, y: number) {
    return this.rig.hitTest(x, y) !== null;
  }

  draw(canvas: SkCanvas, view: Matrix) {
    this.rig.draw(canvas, view);
  }
}
