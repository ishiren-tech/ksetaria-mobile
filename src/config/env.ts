import Constants from 'expo-constants';
import { Platform, TurboModuleRegistry, type TurboModule } from 'react-native';

/** The production API on Cloud Run (see ksetaria-api/.github/workflows/deploy.yml). */
export const PRODUCTION_API_URL = 'https://quextoria-api-45030904551.asia-southeast1.run.app';

/** The API started with `npm run dev` in ksetaria-api. */
const LOCAL_API_PORT = 5176;

interface SourceCodeModule extends TurboModule {
  getConstants(): { scriptURL?: string };
}

/**
 * The host Metro serves this app from. Expo's `hostUri` has it in Expo Go, but
 * is empty in a development build whose dev launcher shares no manifest, so
 * fall back to the URL the JavaScript bundle was loaded from.
 */
function devServerHostname(): string | undefined {
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) return hostUri.split(':')[0];

  const scriptURL =
    TurboModuleRegistry.get<SourceCodeModule>('SourceCode')?.getConstants().scriptURL;
  return scriptURL?.match(/^https?:\/\/([^:/]+)/)?.[1];
}

/**
 * Where the local API is reachable from the device running the app.
 *
 * The iOS Simulator shares the Mac's network, so localhost works. The Android
 * emulator sees the Mac at 10.0.2.2. A physical phone needs the Mac's
 * LAN address, which is the dev server's host.
 */
function localApiUrl(): string {
  if (Platform.OS === 'web') return `http://localhost:${LOCAL_API_PORT}`;

  const devServerHost = devServerHostname();
  const isLanHost = devServerHost && !['localhost', '127.0.0.1'].includes(devServerHost);

  if (Platform.OS === 'android') {
    return `http://${isLanHost ? devServerHost : '10.0.2.2'}:${LOCAL_API_PORT}`;
  }
  return `http://${isLanHost ? devServerHost : 'localhost'}:${LOCAL_API_PORT}`;
}

/**
 * EXPO_PUBLIC_API_URL wins when set, so a dev build can point at production
 * (or a release build at staging) without a code change. Otherwise
 * development talks to the local API and release builds to production.
 */
export const API_BASE_URL: string =
  process.env.EXPO_PUBLIC_API_URL?.trim() || (__DEV__ ? localApiUrl() : PRODUCTION_API_URL);

/** The same Firebase web app the website uses (project `quextoria`). */
export const FIREBASE_CONFIG = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'quextoria',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};
