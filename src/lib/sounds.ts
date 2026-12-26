import { Asset } from 'expo-asset';

import { Sounds } from '../../modules/ksetaria-sounds';

/*
 * What the app's touches sound like, beside how they feel (haptics.ts). The
 * sound is made by scripts/make-water-drop.py.
 */

/** Read once, as the app starts, so the first press already sounds. */
async function loadWaterDrop() {
  if (!Sounds.isAvailable) return;
  const file = await Asset.fromModule(require('@/assets/sounds/water-drop.wav')).downloadAsync();
  if (file.localUri) Sounds.loadPress(file.localUri);
}
// Without it the buttons are only silent.
void loadWaterDrop().catch(() => {});

/** A button did something: a drop of water. Silent when the phone is. */
export function waterDropSound() {
  Sounds.playPress();
}
