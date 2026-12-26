import { Canvas, Picture, Skia, type SkPicture } from '@shopify/react-native-skia';
import { useEffect, useRef, useState } from 'react';
import {
  AppState,
  type GestureResponderEvent,
  StyleSheet,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useReducedMotion, useSharedValue } from 'react-native-reanimated';

import type { Matrix } from '@/lib/familiars/engine';
import {
  QURINOA_BODY_RADIUS,
  QurinoaCharacter,
  QurinoaParticles,
  getQurinoaSceneMapping,
  loadQurinoaImages,
} from '@/lib/familiars/qurinoa';

/*
 * A familiar on a canvas, after ksetaria-web's FamiliarStage: floating,
 * blinking, wandering, motes drifting off it, and its expression cross-fading
 * as it changes. The canvas is larger than the scene (the familiar's spot)
 * so the motes and the wandering spill past its edges.
 *
 * There is no cursor to glance at on a phone; she looks toward a finger while
 * it is on her. Tapping her art (not the space round it) calls
 * `onCharacterPress`. She stays in her spot: she can't be picked up or carried.
 */

const MAX_FRAME_SECONDS = 0.05;
/** The web's gaze reach: looked at within 6 body radii of the eyes, fully at 2.2. */
const GAZE = { nearRadii: 6, fullRadii: 2.2 };
/** inset: -40% -45%, so the canvas is 190% by 180% of the scene. */
const SPILL_X = 0.45;
const SPILL_Y = 0.4;

/** An empty picture, drawn until her first frame is ready. */
function blankPicture() {
  const recorder = Skia.PictureRecorder();
  recorder.beginRecording(Skia.XYWHRect(0, 0, 1, 1));
  return recorder.finishRecordingAsPicture();
}

type Running = {
  character: QurinoaCharacter;
  particles: QurinoaParticles | null;
  redraw: () => void;
  setPaused: (paused: boolean) => void;
};

export function FamiliarStage({
  expression,
  expressionKey = 0,
  onCharacterPress,
  paused = false,
  onReady,
  style,
}: {
  expression: string;
  expressionKey?: number;
  onCharacterPress?: () => void;
  /** Hold her still and stop drawing while she can't be seen (Home, under the chat). */
  paused?: boolean;
  /** Once her first frame is on screen, so another copy of her can hand over without a gap. */
  onReady?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const still = useReducedMotion();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  // Each frame goes to the canvas as a shared value, drawn natively: no React
  // render per frame. Never empty: Skia may draw before her first frame has arrived.
  const [blank] = useState(blankPicture);
  const picture = useSharedValue<SkPicture>(blank);
  const runningRef = useRef<Running | null>(null);
  const pausedRef = useRef(paused);
  const latest = useRef({ expression, onCharacterPress, onReady });
  useEffect(() => {
    latest.current = { expression, onCharacterPress, onReady };
  }, [expression, onCharacterPress, onReady]);
  useEffect(() => {
    pausedRef.current = paused;
    runningRef.current?.setPaused(paused);
  }, [paused]);

  // Shared between the frame loop and the touch handlers.
  const state = useRef({
    view: [1, 0, 0, 1, 0, 0] as Matrix,
    scale: 1,
    finger: null as { x: number; y: number } | null,
  });

  function onLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    if (!size || size.width !== width || size.height !== height) setSize({ width, height });
  }

  useEffect(() => {
    if (!size) return;
    let disposed = false;
    let frameId = 0;
    let lastTime = 0;
    let character: QurinoaCharacter | null = null;
    let particles: QurinoaParticles | null = null;
    const s = state.current;
    // A frame after her first picture is set, so it has been drawn.
    const ready = () =>
      requestAnimationFrame(() => {
        if (!disposed) latest.current.onReady?.();
      });

    const canvasWidth = size.width * (1 + SPILL_X * 2);
    const canvasHeight = size.height * (1 + SPILL_Y * 2);
    const mapping = getQurinoaSceneMapping(size.width, size.height);
    s.scale = mapping.scale;
    s.view = [
      mapping.scale,
      0,
      0,
      mapping.scale,
      size.width * SPILL_X + mapping.originX,
      size.height * SPILL_Y + mapping.originY,
    ];
    const bounds = Skia.XYWHRect(0, 0, canvasWidth, canvasHeight);

    const draw = () => {
      if (!character) return;
      const recorder = Skia.PictureRecorder();
      const canvas = recorder.beginRecording(bounds);
      const [scale, , , , ox, oy] = s.view;
      if (particles) {
        const body = character.getBodyCenter();
        particles.draw(
          canvas,
          ox + body.x * scale,
          oy + body.y * scale,
          QURINOA_BODY_RADIUS * scale
        );
      }
      character.draw(canvas, s.view);
      picture.set(recorder.finishRecordingAsPicture());
    };

    // Toward a finger near her eyes.
    const aim = () => {
      if (!character) return;
      if (!s.finger) return character.lookAt(0, 0);
      const eye = character.getEyeCenter();
      const [scale, , , , ox, oy] = s.view;
      const dx = s.finger.x - (ox + eye.x * scale);
      const dy = s.finger.y - (oy + eye.y * scale);
      const radius = QURINOA_BODY_RADIUS * scale;
      if (Math.hypot(dx, dy) > radius * GAZE.nearRadii) return character.lookAt(0, 0);
      const x = dx / (radius * GAZE.fullRadii);
      const y = dy / (radius * GAZE.fullRadii);
      const length = Math.hypot(x, y);
      character.lookAt(length > 1 ? x / length : x, length > 1 ? y / length : y);
    };

    const frame = (time: number) => {
      frameId = requestAnimationFrame(frame);
      const delta = lastTime ? Math.min((time - lastTime) / 1000, MAX_FRAME_SECONDS) : 0;
      lastTime = time;
      aim();
      character?.update(Date.now(), delta);
      particles?.update(delta);
      draw();
    };

    const drawStill = () => {
      character?.update(Date.now(), 0, { still: true });
      draw();
    };

    // Nothing to animate while the app is in the background, or while she's hidden.
    const stop = () => {
      cancelAnimationFrame(frameId);
      frameId = 0;
      lastTime = 0;
    };
    const start = () => {
      if (frameId || still || !character || pausedRef.current) return;
      if (AppState.currentState !== 'active') return;
      frameId = requestAnimationFrame(frame);
    };
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') start();
      else stop();
    });

    loadQurinoaImages()
      .then((images) => {
        if (disposed) return;
        character = new QurinoaCharacter(images);
        character.setExpression(latest.current.expression, { immediate: true });
        runningRef.current = {
          character,
          particles: null,
          redraw: drawStill,
          setPaused: (next) => (next ? stop() : start()),
        };
        if (still) {
          drawStill();
          return ready();
        }
        particles = new QurinoaParticles();
        runningRef.current.particles = particles;
        // Her first frame, even when she opens hidden, so she's there when shown.
        frame(0);
        if (pausedRef.current) stop();
        ready();
      })
      .catch(() => {
        // The art failed to load; the spot simply stays empty.
      });

    return () => {
      disposed = true;
      runningRef.current = null;
      stop();
      appState.remove();
    };
  }, [size, still, picture]);

  // Expression changes apply to the running stage; a new key replays it.
  useEffect(() => {
    const running = runningRef.current;
    if (!running) return;
    running.character.setExpression(expression, { immediate: still, replay: true });
    if (still) running.redraw();
  }, [expression, expressionKey, still]);

  // --- Touch: tap her ---------------------------------------------------

  function toCanvas(sceneX: number, sceneY: number) {
    return {
      x: sceneX + (size?.width ?? 0) * SPILL_X,
      y: sceneY + (size?.height ?? 0) * SPILL_Y,
    };
  }

  function isOnCharacter(sceneX: number, sceneY: number) {
    const character = runningRef.current?.character;
    if (!character) return false;
    const point = toCanvas(sceneX, sceneY);
    const [scale, , , , ox, oy] = state.current.view;
    return character.hitTest((point.x - ox) / scale, (point.y - oy) / scale);
  }

  // Only a touch on her art is hers; the space round her lets touches through.
  const onStartShouldSetResponder = (event: GestureResponderEvent) =>
    Boolean(latest.current.onCharacterPress) &&
    isOnCharacter(event.nativeEvent.locationX, event.nativeEvent.locationY);

  const onResponderGrant = (event: GestureResponderEvent) => {
    const { locationX, locationY } = event.nativeEvent;
    state.current.finger = toCanvas(locationX, locationY);
  };

  const onResponderEnd = (released: boolean) => {
    state.current.finger = null;
    if (released) latest.current.onCharacterPress?.();
  };

  return (
    <Animated.View
      style={[styles.scene, style]}
      onLayout={onLayout}
      onStartShouldSetResponder={onStartShouldSetResponder}
      onResponderGrant={onResponderGrant}
      onResponderRelease={() => onResponderEnd(true)}
      onResponderTerminate={() => onResponderEnd(false)}>
      {size ? (
        <Canvas
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: -size.width * SPILL_X,
            top: -size.height * SPILL_Y,
            width: size.width * (1 + SPILL_X * 2),
            height: size.height * (1 + SPILL_Y * 2),
          }}>
          <Picture picture={picture} />
        </Canvas>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scene: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
});
