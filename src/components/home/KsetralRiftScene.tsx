import * as Device from 'expo-device';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useRef } from 'react';
import { AppState, PixelRatio, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import * as THREE from 'three';

import { useUserSettings } from '@/lib/queries';
import { useTheme } from '@/lib/themeContext';

/*
 * The Ksetral Rift on Home: ksetaria-web's KsetralRiftScene in the dark
 * theme. A torn ring of particles in cyan, magenta and violet, added onto
 * each other so they glow where they gather, over a soft core with a glare
 * that sweeps across it now and then. `frenzy` (0 calm .. 1 wild) churns it
 * and sets its heartbeat going, as when a familiar waits inside.
 *
 * In the light theme the dots are drawn over the page rather than added up
 * (light added to a pale page would wash out), deeper and fuller, without
 * the core and glare, as on the web.
 *
 * The web's pointer pull is left out: there is no cursor to follow on a phone.
 * The sign-in screens use the white version (components/auth/KsetralRift).
 */

// ksetaria-web/src/data/ksetralCluster.js. The iOS Simulator draws OpenGL in
// software and stalls on the web's full cloud, so it gets a lighter one.
const PARTICLE_COUNT = Device.isDevice ? 9000 : 3000;
const CLUSTER_RADIUS = 1.08;
const POINT_SIZE = 0.04;
const CYAN = [0.35, 0.85, 1.0];
const MAGENTA = [0.85, 0.25, 0.95];
const VIOLET = [0.55, 0.4, 1.0];
// The light theme's: deeper tints that still read on its pale backgrounds.
const CYAN_LIGHT = [0.18, 0.64, 1.0];
const MAGENTA_LIGHT = [0.9, 0.3, 0.96];
const VIOLET_LIGHT = [0.56, 0.34, 1.0];
const BEAT_CALM_BPM = 48;
const BEAT_WILD_BPM = 100;
const BEAT_ECHO_S = 0.17;
const GLARE_PRIMARY_SPEED = 0.62;
const GLARE_SECONDARY_SPEED = 0.36;
const GLARE_PRIMARY_SHARPNESS = 22;
const GLARE_SECONDARY_SHARPNESS = 28;

/** gl_PointSize is in device pixels; the web's sizes were tuned on 2x screens. */
const POINT_SCALE = PixelRatio.get() / 2;
/** expo-gl can be outrun by a frame every vsync; ~30 a second is plenty. */
const FRAME_INTERVAL_MS = 33;

const vertexShader = `
uniform float uTime;
uniform float uSize;
uniform float uFrenzy;
uniform float uBeat;
uniform float uBeatAge;
attribute float aSeed;
attribute float aKind;
attribute vec3 aColor;
varying vec3 vColor;
varying float vAlpha;

vec3 curlNoise(vec3 p) {
  float t = uTime * 0.45;
  float n1 = sin(p.y * 3.2 + t) * cos(p.z * 2.4 - t * 0.8);
  float n2 = sin(p.z * 2.8 - t * 1.1) * cos(p.x * 3.0 + t * 0.6);
  float n3 = sin(p.x * 2.6 + t * 0.7) * cos(p.y * 2.9 - t * 0.9);
  return vec3(n1, n2, n3);
}

void main() {
  vec3 pos = position;
  float seed = aSeed;
  float kind = aKind;
  float rad = length(pos.xy) + 0.0001;
  float angle = atan(pos.y, pos.x);

  float spin = uTime * mix(0.55, 0.22, kind) + seed * 6.2831;
  float swirl = sin(angle * 3.0 + uTime * 1.1 + seed * 8.0) * mix(0.04, 0.11, 1.0 - kind);
  float tear = sin(angle * 5.0 + uTime * 0.7 + seed * 4.0) * 0.045 * (1.0 - kind * 0.35);

  float c = cos(spin * 0.18);
  float s = sin(spin * 0.18);
  vec2 xy = pos.xy;
  xy = mat2(c, -s, s, c) * xy;
  xy *= 1.0 + swirl + tear;
  pos.xy = xy;

  float through = sin(uTime * 1.35 + seed * 12.0 + pos.y * 2.2);
  pos.z += through * mix(0.22, 0.05, kind);
  pos.z += sin(uTime * 0.9 + angle * 2.0) * 0.04 * kind;

  vec3 curl = curlNoise(pos * 1.35 + seed);
  pos += curl * mix(0.05, 0.14, kind);

  float inhale = sin(uTime * 0.85 + seed * 3.0) * 0.03;
  pos.xy *= 1.0 + inhale * kind;

  float beat = uBeat * uFrenzy;
  float snap = 1.0 + uBeat * 1.6;
  float ringWave = sin(angle * 6.0 - uTime * 4.2 + seed * 2.0) * 0.17 * snap;
  float pulseWave = sin(rad * 9.0 - uTime * 5.5) * 0.13 * snap;
  float chop = sin(angle * 11.0 + uTime * 6.3 + seed * 7.0) * 0.06 * snap;
  float shock = exp(-pow(rad - uBeatAge * 3.4, 2.0) * 16.0) * exp(-uBeatAge * 2.6);
  pos.xy *= 1.0 + uFrenzy * (ringWave + pulseWave + chop) + beat * 0.32 + shock * uFrenzy * 0.38;
  pos.z += uFrenzy * sin(angle * 4.0 + uTime * 3.6 + seed * 9.0) * 0.42;
  pos.z += beat * (seed - 0.5) * 0.9 + shock * uFrenzy * 0.45;

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  float depthScale = clamp(8.0 / -mvPosition.z, 0.55, 2.4);
  gl_PointSize = uSize * depthScale * (220.0 / max(1.0, -mvPosition.z));
  gl_Position = projectionMatrix * mvPosition;

  float centerGlow = 1.0 - kind;
  float rimGlow = mix(0.88, 0.85, kind);
  float pulse = 0.72 + 0.28 * sin(uTime * 2.2 + seed * 10.0 + angle * 2.0);
  float heart = 0.78 + 0.16 * sin(uTime * 2.8 + seed * 6.0);
  vColor = mix(aColor * 1.12, aColor, kind);
  vAlpha = (rimGlow + centerGlow * 0.22) * mix(heart, pulse, kind) * (1.0 + uFrenzy * 0.35 + beat * 0.9);
}
`;

const fragmentShader = `
uniform float uIsLight;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d = length(uv);
  if (d > 0.5) discard;
  float glow = pow(1.0 - d * 2.0, 1.65);
  float core = pow(1.0 - d * 2.0, 4.2);
  vec3 ink = vColor;
  if (uIsLight > 0.5) {
    // Over a pale page the three tints average out toward grey: lift their saturation.
    float lum = dot(ink, vec3(0.299, 0.587, 0.114));
    ink = clamp(mix(vec3(lum), ink, 1.6), 0.0, 1.0);
  }
  vec3 color = ink * (mix(0.5, 0.92, uIsLight) + glow * mix(1.05, 0.22, uIsLight))
    + vec3(core * mix(0.7, 0.06, uIsLight));
  float alpha = (glow * mix(0.98, 0.9, uIsLight) + core * mix(0.4, 0.55, uIsLight))
    * vAlpha
    * mix(1.0, 1.5, uIsLight);
  gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
}
`;

const glowVertexShader = `
uniform float uTime;
uniform float uGlare;
varying vec2 vUv;

void main() {
  vUv = uv;
  float pulse = 1.0 + 0.04 * sin(uTime * 2.4) + uGlare * 0.05;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position * pulse, 1.0);
}
`;

const glowFragmentShader = `
uniform float uTime;
uniform float uGlare;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  p.x *= 0.78;
  p.y *= 1.05;
  float r = length(p);
  float core = exp(-r * r * 8.5);
  float halo = exp(-r * r * 3.4);
  float pulse = 0.88 + 0.08 * sin(uTime * 2.6);
  float cs = cos(0.55);
  float sn = sin(0.55);
  vec2 gp = vec2(cs * p.x - sn * p.y, sn * p.x + cs * p.y);
  float thinStreak = exp(-abs(gp.x) * 22.0) * exp(-abs(gp.y) * 1.85);
  float thinCore = exp(-abs(gp.x) * 34.0) * exp(-abs(gp.y) * 3.1);
  float glare = uGlare * (thinCore + thinStreak * 0.55);
  vec3 cyan = vec3(0.45, 0.85, 1.0);
  vec3 magenta = vec3(0.9, 0.35, 1.0);
  vec3 white = vec3(0.92, 0.96, 1.0);
  vec3 baseColor = mix(magenta, cyan, 0.45 + 0.2 * sin(uTime * 1.4)) * (core * 0.55 + halo * 0.22);
  vec3 color = baseColor + mix(cyan, white, 0.55) * glare;
  float alpha = (core * 0.32 + halo * 0.14) * pulse + glare * 0.48;
  if (alpha < 0.018 || r > 1.15) discard;
  gl_FragColor = vec4(color, alpha);
}
`;

/** The web's createParticleAttributes: rim, inner band and heart. */
function createParticleAttributes(count: number, radius: number, light: boolean) {
  const cyan = light ? CYAN_LIGHT : CYAN;
  const magenta = light ? MAGENTA_LIGHT : MAGENTA;
  const violet = light ? VIOLET_LIGHT : VIOLET;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const kinds = new Float32Array(count);
  const rx = radius * 0.78;
  const ry = radius * 1.18;
  const cap = light ? 1 : 1.15;

  for (let i = 0; i < count; i += 1) {
    const seed = Math.random();
    const angle = Math.random() * Math.PI * 2;
    const roll = Math.random();
    let x: number;
    let y: number;
    let z: number;
    let kind: number;

    if (roll < (light ? 0.8 : 0.72)) {
      const rim = 0.9 + Math.pow(Math.random(), 0.22) * 0.12;
      const jagged = 1 + Math.sin(angle * 4.0 + seed * 9.0) * 0.055 * (0.5 + seed);
      const flare = 1 + (Math.random() - 0.5) * 0.06;
      x = Math.cos(angle) * rx * rim * jagged * flare;
      y = Math.sin(angle) * ry * rim * jagged * flare;
      z = (Math.random() - 0.5) * radius * 0.18;
      kind = 1;
    } else if (roll < (light ? 0.92 : 0.84)) {
      const band = 0.55 + Math.pow(Math.random(), 0.55) * 0.32;
      const wave = 1 + Math.sin(angle * 3.0 + seed * 6.0) * 0.08;
      x = Math.cos(angle) * rx * band * wave;
      y = Math.sin(angle) * ry * band * wave;
      z = (Math.random() - 0.5) * radius * 0.35;
      kind = 0.55;
    } else {
      const core = Math.pow(Math.random(), light ? 2.6 : 2.1) * (light ? 0.28 : 0.38);
      x = Math.cos(angle) * rx * core;
      y = Math.sin(angle) * ry * core;
      z = (Math.random() - 0.5) * radius * (light ? 0.55 : 0.85);
      kind = light ? 0.2 : 0.08;
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    // Cool cyan along one side, warm magenta along the other, violet between.
    const edgeMix = (Math.sin(angle) + 1) * 0.5;
    const depthMix = Math.min(1, Math.abs(z) / (radius * 0.9));
    const cool = edgeMix * 0.7 + (1 - depthMix) * 0.3;
    const warm = 1 - cool;
    const mid = Math.sin(cool * Math.PI) * (0.35 + kind * 0.25);
    const boost = 1 + (1 - kind) * (light ? 0.08 : 0.2);
    colors[i * 3] = Math.min(cap, (cyan[0] * cool + magenta[0] * warm + violet[0] * mid) * boost);
    colors[i * 3 + 1] = Math.min(
      cap,
      (cyan[1] * cool + magenta[1] * warm + violet[1] * mid * 0.85) * boost
    );
    colors[i * 3 + 2] = Math.min(
      cap,
      (cyan[2] * cool + magenta[2] * warm + violet[2] * mid * 0.9) * boost
    );
    seeds[i] = seed;
    kinds[i] = kind;
  }

  return { positions, colors, seeds, kinds };
}

export function KsetralRiftScene({
  frenzy = 0,
  particles = PARTICLE_COUNT,
  style,
}: {
  frenzy?: number;
  /** Fewer for a small rift (the chat button's), which needs far less to read. */
  particles?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const light = useTheme().name === 'light';
  const reduceMotion = useReducedMotion();
  const settings = useUserSettings();
  // The web stills the rift with the background animation too.
  const still = reduceMotion || Boolean(settings.data?.disableBgAnimation);
  const frenzyRef = useRef(frenzy);
  const stillRef = useRef(still);
  // The GL loop reads these each frame, so they follow the props without a re-render.
  useEffect(() => {
    frenzyRef.current = frenzy;
    stillRef.current = still;
  }, [frenzy, still]);
  const frameRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const disposeRef = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      clearTimeout(frameRef.current);
      disposeRef.current?.();
    },
    []
  );

  function onContextCreate(gl: ExpoWebGLRenderingContext) {
    // A theme change makes a new GLView (see its key): stop the old one first.
    clearTimeout(frameRef.current);
    disposeRef.current?.();
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const canvas = {
      width,
      height,
      style: {},
      clientWidth: width,
      clientHeight: height,
      addEventListener: () => {},
      removeEventListener: () => {},
      getContext: () => gl,
    } as unknown as HTMLCanvasElement;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      context: gl as unknown as WebGL2RenderingContext,
      alpha: true,
      antialias: false,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.z = 4.2;

    const { positions, colors, seeds, kinds } = createParticleAttributes(
      particles,
      CLUSTER_RADIUS,
      light
    );
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));

    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: light ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: POINT_SIZE * POINT_SCALE * (light ? 1.08 : 1) },
        uIsLight: { value: light ? 1 : 0 },
        uFrenzy: { value: 0 },
        uBeat: { value: 0 },
        uBeatAge: { value: 10 },
      },
    });
    const points = new THREE.Points(geometry, material);
    scene.add(points);

    const glowMaterial = new THREE.ShaderMaterial({
      vertexShader: glowVertexShader,
      fragmentShader: glowFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uGlare: { value: 0 } },
    });
    const glowGeometry = new THREE.PlaneGeometry(CLUSTER_RADIUS * 1.2, CLUSTER_RADIUS * 1.65);
    const glow = new THREE.Mesh(glowGeometry, glowMaterial);
    glow.position.z = -0.05;
    glow.visible = !light;
    scene.add(glow);

    let elapsed = 0;
    let last = performance.now();
    let currentFrenzy = 0;
    let beats = 0;

    const renderFrame = () => {
      const now = performance.now();
      const delta = Math.min((now - last) / 1000, 0.05);
      last = now;
      const isStill = stillRef.current;

      currentFrenzy += (frenzyRef.current - currentFrenzy) * (1 - Math.exp(-delta * 4));
      elapsed += delta * (1 + currentFrenzy * 1.6);
      material.uniforms.uFrenzy.value = currentFrenzy;

      if (isStill) {
        material.uniforms.uTime.value = 0;
        glowMaterial.uniforms.uTime.value = 0;
        glowMaterial.uniforms.uGlare.value = 0;
        points.rotation.set(0, 0, 0);
      } else {
        // The heartbeat: a thump, then its softer echo ("ba-dum"), faster as it churns.
        const bpm = BEAT_CALM_BPM + (BEAT_WILD_BPM - BEAT_CALM_BPM) * currentFrenzy;
        beats += (delta * bpm) / 60;
        const sinceBeat = (beats % 1) * (60 / bpm);
        const thump = (seconds: number) => (seconds >= 0 ? Math.exp(-seconds * 14) : 0);
        const envelope = thump(sinceBeat) + 0.6 * thump(sinceBeat - BEAT_ECHO_S);
        material.uniforms.uBeat.value = envelope;
        material.uniforms.uBeatAge.value = sinceBeat;
        material.uniforms.uTime.value = elapsed;
        glowMaterial.uniforms.uTime.value = elapsed;

        const primary = Math.pow(
          Math.max(0, Math.sin(elapsed * GLARE_PRIMARY_SPEED)),
          GLARE_PRIMARY_SHARPNESS
        );
        const secondary = Math.pow(
          Math.max(0, Math.sin(elapsed * GLARE_SECONDARY_SPEED + 1.85)),
          GLARE_SECONDARY_SHARPNESS
        );
        glowMaterial.uniforms.uGlare.value = Math.min(
          1,
          primary * 0.85 +
            secondary * 0.5 +
            currentFrenzy * (0.3 + 0.15 * Math.sin(elapsed * 9) + envelope * 0.7)
        );
        points.rotation.y = Math.sin(elapsed * 0.22) * 0.12;
        points.rotation.x = Math.sin(elapsed * 0.18) * 0.06;
        points.rotation.z = Math.sin(elapsed * 0.15) * 0.04;
      }
      glow.rotation.copy(points.rotation);

      renderer.render(scene, camera);
      gl.endFrameEXP();
      // A still rift is checked slowly, so turning the animation back on resumes it.
      // Nothing is drawn while the app is in the background.
      frameRef.current =
        AppState.currentState === 'active'
          ? setTimeout(renderFrame, isStill ? 500 : FRAME_INTERVAL_MS)
          : undefined;
    };
    renderFrame();
    const appState = AppState.addEventListener('change', (next) => {
      if (next !== 'active' || frameRef.current !== undefined) return;
      last = performance.now();
      renderFrame();
    });

    disposeRef.current = () => {
      appState.remove();
      geometry.dispose();
      material.dispose();
      glowGeometry.dispose();
      glowMaterial.dispose();
      renderer.dispose();
    };
  }

  return (
    <GLView
      key={light ? 'light' : 'dark'}
      style={style}
      onContextCreate={onContextCreate}
      pointerEvents="none"
    />
  );
}
