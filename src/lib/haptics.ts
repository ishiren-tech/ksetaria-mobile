import * as Haptics from 'expo-haptics';

/*
 * What the app's touches feel like. On iOS these are silent while the
 * microphone is on unless the audio session allows them, which
 * modules/ksetaria-speech does. A device that can't vibrate just doesn't.
 */

/** A button did something: a light tap. */
export function tapHaptic() {
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

/** A choice changed (a toggle, a tab, an option): a small tick. */
export function selectionHaptic() {
  void Haptics.selectionAsync().catch(() => {});
}
