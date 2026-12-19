import { requireOptionalNativeModule, type EventSubscription } from 'expo';

/*
 * On-device speech recognition (iOS Speech framework), from
 * ios/KsetariaSpeechModule.swift, for talking to the familiar. Elsewhere
 * (Android, web) the module is missing and isAvailable is false.
 */

export type SpeechPermission = 'granted' | 'denied' | 'undetermined';

export type SpeechStartOptions = {
  /** Words to listen out for that a dictionary wouldn't know, such as the familiar's name. */
  contextualStrings?: string[];
  /** How long a pause ends what is being said, in milliseconds. */
  silenceMs?: number;
  locale?: string;
};

type NativeModule = {
  isAvailable(): boolean;
  permissionState(): SpeechPermission;
  requestPermissions(): Promise<'granted' | 'denied'>;
  isActive(): boolean;
  start(options: SpeechStartOptions): Promise<void>;
  stop(): Promise<void>;
  reset(): Promise<void>;
  addListener(
    event: 'onTranscript',
    listener: (event: { text: string; isFinal: boolean }) => void
  ): EventSubscription;
  addListener(
    event: 'onStateChange',
    listener: (event: { listening: boolean }) => void
  ): EventSubscription;
  addListener(event: 'onError', listener: (event: { message: string }) => void): EventSubscription;
};

const native = requireOptionalNativeModule<NativeModule>('KsetariaSpeech');

export const Speech = {
  isAvailable: () => Boolean(native?.isAvailable()),
  permissionState: (): SpeechPermission => native?.permissionState() ?? 'denied',
  requestPermissions: async (): Promise<'granted' | 'denied'> =>
    native ? native.requestPermissions() : 'denied',
  isActive: () => Boolean(native?.isActive()),
  start: async (options: SpeechStartOptions = {}) => native?.start(options),
  stop: async () => native?.stop(),
  reset: async () => native?.reset(),
  onTranscript: (listener: (text: string, isFinal: boolean) => void) =>
    native?.addListener('onTranscript', (event) => listener(event.text, event.isFinal)) ?? null,
  onStateChange: (listener: (listening: boolean) => void) =>
    native?.addListener('onStateChange', (event) => listener(event.listening)) ?? null,
  onError: (listener: (message: string) => void) =>
    native?.addListener('onError', (event) => listener(event.message)) ?? null,
};
