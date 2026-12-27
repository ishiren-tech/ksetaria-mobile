import { useIsFocused } from 'expo-router';
import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/*
 * Going from one auth page to another: the page being left fades out, and only
 * then does the next one fade in. The pages are see-through, over one shared
 * sky, so the stack's own fade would show both at once: it lays the new page
 * over the old, which stays put until the end. The stack doesn't animate
 * (the (auth) layout); each page fades itself, and waits for its pictures (the
 * logo is one a letter) so none of them pops in after it.
 */

const FADE_OUT_MS = 240;
const FADE_IN_MS = 420;
/** Shown by then all the same, if a picture never loads. */
const PICTURES_WAIT_MS = 600;

/** `leave(go)` fades this page out, then calls `go` to move to the next one. */
export function useLeavePage() {
  const isFocused = useIsFocused();
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Another page has taken over: this one is ready to be shown again (Back).
  if (leaving && !isFocused) setLeaving(false);
  // Swiped away while fading: it has already been left.
  useEffect(() => () => clearTimeout(timer.current), []);

  const leave = useCallback((go: () => void) => {
    Keyboard.dismiss();
    setLeaving(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(go, FADE_OUT_MS);
  }, []);

  return { leaving, leave };
}

/** How a picture tells its page that it is there, then that it has loaded. */
export const PagePicturesContext = createContext<{ add: () => void; done: () => void } | null>(
  null
);

/** Whether every picture the page opened with has loaded. */
export function usePagePictures() {
  const waiting = useRef(0);
  const [loaded, setLoaded] = useState(false);
  const [pictures] = useState(() => ({
    add: () => {
      waiting.current += 1;
    },
    done: () => {
      waiting.current -= 1;
      if (waiting.current <= 0) setLoaded(true);
    },
  }));

  useEffect(() => {
    // The pictures' own effects have run by now: a page without any is ready.
    const timer = setTimeout(() => setLoaded(true), waiting.current ? PICTURES_WAIT_MS : 0);
    return () => clearTimeout(timer);
  }, []);

  return { loaded, pictures };
}

/**
 * A page's opacity: up as it is arrived at or come back to, down as it is left.
 * `startsShown` for Start, whose own opening brings it in.
 */
export function usePageFade(leaving: boolean, { ready = true, startsShown = false } = {}) {
  const shown = useIsFocused() && ready && !leaving;
  const opacity = useSharedValue(startsShown ? 1 : 0);

  useEffect(() => {
    opacity.set(
      withTiming(shown ? 1 : 0, {
        duration: shown ? FADE_IN_MS : FADE_OUT_MS,
        easing: Easing.inOut(Easing.quad),
      })
    );
  }, [shown, opacity]);

  return useAnimatedStyle(() => ({ opacity: opacity.get() }));
}
