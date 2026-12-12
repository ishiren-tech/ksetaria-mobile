import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, initializeAuth, type Auth, type Persistence } from 'firebase/auth';
import * as FirebaseAuth from 'firebase/auth';

import { FIREBASE_CONFIG } from '@/config/env';

// Metro resolves firebase/auth to its React Native build, which exports
// getReactNativePersistence; TypeScript reads the browser typings, which do
// not declare it.
const { getReactNativePersistence } = FirebaseAuth as unknown as {
  getReactNativePersistence: (storage: typeof AsyncStorage) => Persistence;
};

const isFirstInit = getApps().length === 0;
const app = isFirstInit ? initializeApp(FIREBASE_CONFIG) : getApp();

// Persisted in AsyncStorage so a signed-in user stays signed in across launches.
// initializeAuth may only run once per app; Fast Refresh re-runs this module.
export const auth: Auth = isFirstInit
  ? initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) })
  : getAuth(app);
