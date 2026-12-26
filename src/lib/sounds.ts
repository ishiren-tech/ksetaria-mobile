import { Asset } from 'expo-asset';
import { createContext } from 'react';

import { Sounds } from '../../modules/ksetaria-sounds';

/*
 * What the app sounds like, beside how its touches feel (haptics.ts). Silent
 * when the phone is. The sounds are made by scripts/make-water-drop.py and
 * scripts/make-portal-dive.py.
 */

const SOUNDS = {
  'water-drop': require('@/assets/sounds/water-drop.wav'),
  'portal-dive': require('@/assets/sounds/portal-dive.wav'),
} as const;

/** Read once, as the app starts, so the first of each already sounds. */
async function load(name: keyof typeof SOUNDS) {
  const file = await Asset.fromModule(SOUNDS[name]).downloadAsync();
  if (file.localUri) Sounds.load(name, file.localUri);
}
if (Sounds.isAvailable) {
  // One that can't be had is only missed.
  for (const name of Object.keys(SOUNDS) as (keyof typeof SOUNDS)[]) load(name).catch(() => {});
}

/** Whether buttons are heard here: everywhere but the pages before the app (Start, sign-in, sign-up). */
export const PressSoundContext = createContext(true);

/** A button did something: a drop of water. */
export function waterDropSound() {
  Sounds.play('water-drop');
}

/** The portal's dive: air rushing in and around, timed to PORTAL_DIVE_MS. */
export function portalDiveSound() {
  Sounds.play('portal-dive');
}
