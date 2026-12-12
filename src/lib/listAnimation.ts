import { FadeInLeft } from 'react-native-reanimated';

/*
 * How a list's items arrive: each slides in from the left, moving right into
 * place as it fades in, a beat after the one above it, so the list fills in
 * one by one. Only the first screenful is staggered; items that appear later,
 * as the list scrolls, come straight in. Reduced motion (the system setting) skips it, as Reanimated's
 * layout animations do by default.
 */

const STAGGERED = 12;
const STEP_MS = 100;
const DURATION_MS = 550;

export function listItemEntering(index: number) {
  return FadeInLeft.delay(index < STAGGERED ? index * STEP_MS : 0).duration(DURATION_MS);
}
