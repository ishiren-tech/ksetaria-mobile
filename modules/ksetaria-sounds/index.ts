import { requireOptionalNativeModule } from 'expo';

/*
 * The app's own short sounds, from ios/KsetariaSoundsModule.swift. Elsewhere
 * (Android, web) the module is missing and the app makes no sound.
 */

type NativeModule = {
  load?(name: string, url: string): boolean;
  play?(name: string): void;
};

const native = requireOptionalNativeModule<NativeModule>('KsetariaSounds');

export const Sounds = {
  isAvailable: native != null,
  load: (name: string, url: string) => Boolean(native?.load?.(name, url)),
  play: (name: string) => native?.play?.(name),
};
