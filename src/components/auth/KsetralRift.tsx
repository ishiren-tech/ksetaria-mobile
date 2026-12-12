import * as Device from 'expo-device';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useRef } from 'react';
import { AppState, PixelRatio, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import * as THREE from 'three';

/*
 * The Ksetral Rift torn open in the heart of the sky gate: a ring of glowing
 * particles, drawn with WebGL. Ported from ksetaria-web's KsetralRiftScene in
 * its dark palette, now that the gate stands in a night sky: cyan, magenta and
 * violet particles in the dark layout, added onto each other so they glow,
 * over the soft coloured light that fills the rift.
 *
 * The web scene's pointer pull, frenzy, heartbeat and glare are left out: the
 * sky gate never drives them, so they are always at rest there.
 */

// ksetaria-web/src/data/ksetralCluster.js. The iOS Simulator draws OpenGL in
// software, and 9000 points stall it on its first frame, so it gets a lighter
// cloud; a real phone's GPU draws the web's full count.
const PARTICLE_COUNT = Device.isDevice ? 9000 : 3000;
const CLUSTER_RADIUS = 1.08;
const POINT_SIZE = 0.04;

/** ksetaria-web/src/data/ksetralCluster.js: the rift's dark-theme colours, as RGB 0–1. */
const CYAN = [0.35, 0.85, 1.0];
const MAGENTA = [0.85, 0.25, 0.95];
const VIOLET = [0.55, 0.4, 1.0];
/** Colours may run a little past 1 in the dark palette, so the centre burns brighter. */
const COLOR_CAP = 1.15;

/**
 * gl_PointSize is in device pixels. The web's sizes were tuned on 2x
 * screens, so they are scaled by this screen's density over 2 to come out
 * the same size in points.
 */
const POINT_SCALE = PixelRatio.get() / 2;

/**
 * expo-gl runs GL commands on its own thread. Handing it a new frame on every
 * animation frame can outrun that thread, and then no frame is ever shown, so
 * frames are paced: ~30 a second is plenty for a slow drift.
 */
const FRAME_INTERVAL_MS = 33;

const vertexShader = `
uniform float uTime;
uniform float uSize;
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

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  float depthScale = clamp(8.0 / -mvPosition.z, 0.55, 2.4);
  gl_PointSize = uSize * depthScale * (220.0 / max(1.0, -mvPosition.z));
  gl_Position = projectionMatrix * mvPosition;

  float centerGlow = 1.0 - kind;
  float rimGlow = mix(0.88, 0.85, kind);
  float pulse = 0.72 + 0.28 * sin(uTime * 2.2 + seed * 10.0 + angle * 2.0);
  float heart = 0.78 + 0.16 * sin(uTime * 2.8 + seed * 6.0);
  vColor = mix(aColor * 1.12, aColor, kind);
  vAlpha = (rimGlow + centerGlow * 0.22) * mix(heart, pulse, kind);
}
`;

// The web's fragment shader in the dark theme: each dot its colour, brightening
// to a white-hot core.
const fragmentShader = `
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 uv = gl_PointCoord - vec2(0.5);
  float d = length(uv);
  if (d > 0.5) discard;
  float glow = pow(1.0 - d * 2.0, 1.65);
  float core = pow(1.0 - d * 2.0, 4.2);
  vec3 color = vColor * (0.5 + glow * 1.05) + vec3(core * 0.7);
  float alpha = (glow * 0.98 + core * 0.4) * vAlpha;
  gl_FragColor = vec4(color, alpha);
}
`;

// The web's glow plane, dark theme, glare at rest: a soft magenta-to-cyan
// light filling the rift, breathing slowly.
const glowVertexShader = `
uniform float uTime;
varying vec2 vUv;

void main() {
  vUv = uv;
  float pulse = 1.0 + 0.04 * sin(uTime * 2.4);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position * pulse, 1.0);
}
`;

const glowFragmentShader = `
uniform float uTime;
varying vec2 vUv;

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  p.x *= 0.78;
  p.y *= 1.05;
  float r = length(p);
  float core = exp(-r * r * 8.5);
  float halo = exp(-r * r * 3.4);
  float pulse = 0.88 + 0.08 * sin(uTime * 2.6);
  vec3 cyan = vec3(0.45, 0.85, 1.0);
  vec3 magenta = vec3(0.9, 0.35, 1.0);
  vec3 color = mix(magenta, cyan, 0.45 + 0.2 * sin(uTime * 1.4)) * (core * 0.55 + halo * 0.22);
  float alpha = (core * 0.32 + halo * 0.14) * pulse;
  if (alpha < 0.018 || r > 1.15) discard;
  gl_FragColor = vec4(color, alpha);
}
`;

/** The web's createParticleAttributes, dark palette. */
function createParticleAttributes(count: number, radius: number) {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const kinds = new Float32Array(count);
  const rx = radius * 0.78;
  const ry = radius * 1.18;

  for (let i = 0; i < count; i += 1) {
    const seed = Math.random();
    const angle = Math.random() * Math.PI * 2;
    const roll = Math.random();
    let x: number;
    let y: number;
    let z: number;
    let kind: number;

    if (roll < 0.72) {
      // The rim.
      const rim = 0.9 + Math.pow(Math.random(), 0.22) * 0.12;
      const jagged = 1 + Math.sin(angle * 4.0 + seed * 9.0) * 0.055 * (0.5 + seed);
      const flare = 1 + (Math.random() - 0.5) * 0.06;
      x = Math.cos(angle) * rx * rim * jagged * flare;
      y = Math.sin(angle) * ry * rim * jagged * flare;
      z = (Math.random() - 0.5) * radius * 0.18;
      kind = 1;
    } else if (roll < 0.84) {
      // The band inside it.
      const band = 0.55 + Math.pow(Math.random(), 0.55) * 0.32;
      const wave = 1 + Math.sin(angle * 3.0 + seed * 6.0) * 0.08;
      x = Math.cos(angle) * rx * band * wave;
      y = Math.sin(angle) * ry * band * wave;
      z = (Math.random() - 0.5) * radius * 0.35;
      kind = 0.55;
    } else {
      // The heart.
      const core = Math.pow(Math.random(), 2.1) * 0.38;
      x = Math.cos(angle) * rx * core;
      y = Math.sin(angle) * ry * core;
      z = (Math.random() - 0.5) * radius * 0.85;
      kind = 0.08;
    }

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;

    // Cyan toward the top and the front, magenta toward the bottom and the
    // depths, violet between.
    const edgeMix = (Math.sin(angle) + 1) * 0.5;
    const depthMix = Math.min(1, Math.abs(z) / (radius * 0.9));
    const cool = edgeMix * 0.7 + (1 - depthMix) * 0.3;
    const warm = 1 - cool;
    const mid = Math.sin(cool * Math.PI) * (0.35 + kind * 0.25);
    const centerBoost = 1 + (1 - kind) * 0.2;
    const tint = (channel: number, midShare: number) =>
      Math.min(
        COLOR_CAP,
        (CYAN[channel] * cool + MAGENTA[channel] * warm + VIOLET[channel] * mid * midShare) *
          centerBoost
      );
    colors[i * 3] = tint(0, 1);
    colors[i * 3 + 1] = tint(1, 0.85);
    colors[i * 3 + 2] = tint(2, 0.9);

    seeds[i] = seed;
    kinds[i] = kind;
  }

  return { positions, colors, seeds, kinds };
}

export function KsetralRift({ style }: { style?: StyleProp<ViewStyle> }) {
  const reduceMotion = useReducedMotion();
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
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;

    // three wants a canvas; the GL context is all it draws through here.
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
      premultipliedAlpha: true,
      antialias: false,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.z = 4.2;

    const { positions, colors, seeds, kinds } = createParticleAttributes(
      PARTICLE_COUNT,
      CLUSTER_RADIUS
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
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: POINT_SIZE * POINT_SCALE },
      },
    });

    const points = new THREE.Points(geometry, material);
    scene.add(points);

    const glowGeometry = new THREE.PlaneGeometry(CLUSTER_RADIUS * 1.2, CLUSTER_RADIUS * 1.65);
    const glowMaterial = new THREE.ShaderMaterial({
      vertexShader: glowVertexShader,
      fragmentShader: glowFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
    });
    const glow = new THREE.Mesh(glowGeometry, glowMaterial);
    glow.position.z = -0.05;
    scene.add(glow);

    let elapsed = 0;
    let last = performance.now();

    const renderFrame = () => {
      const now = performance.now();
      elapsed += Math.min((now - last) / 1000, 0.05);
      last = now;
      material.uniforms.uTime.value = elapsed;
      points.rotation.y = Math.sin(elapsed * 0.22) * 0.12;
      points.rotation.x = Math.sin(elapsed * 0.18) * 0.06;
      points.rotation.z = Math.sin(elapsed * 0.15) * 0.04;
      glowMaterial.uniforms.uTime.value = elapsed;
      glow.rotation.copy(points.rotation);
      renderer.render(scene, camera);
      gl.endFrameEXP();
      // Nothing is drawn while the app is in the background.
      frameRef.current =
        !reduceMotion && AppState.currentState === 'active'
          ? setTimeout(renderFrame, FRAME_INTERVAL_MS)
          : undefined;
    };
    renderFrame();
    const appState = AppState.addEventListener('change', (next) => {
      if (next !== 'active' || reduceMotion || frameRef.current !== undefined) return;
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

  return <GLView style={style} onContextCreate={onContextCreate} pointerEvents="none" />;
}
