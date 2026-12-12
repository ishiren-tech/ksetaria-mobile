import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  type Auth,
} from 'firebase/auth';

import { FIREBASE_CONFIG } from '@/config/env';

const isFirstInit = getApps().length === 0;
const app = isFirstInit ? initializeApp(FIREBASE_CONFIG) : getApp();

// Same persistence as the website.
export const auth: Auth = isFirstInit
  ? initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
  : getAuth(app);
