import { requireOptionalNativeModule } from 'expo';

/*
 * The sound of a button being pressed, from ios/KsetariaSoundsModule.swift.
 * Elsewhere (Android, web) the module is missing and buttons are silent.
 */

type NativeModule = {
  loadPress(url: string): boolean;
  playPress(): void;
};

const native = requireOptionalNativeModule<NativeModule>('KsetariaSounds');

export const Sounds = {
  isAvailable: native != null,
  loadPress: (url: string) => Boolean(native?.loadPress(url)),
  playPress: () => native?.playPress(),
};
