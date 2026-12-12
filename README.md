# Ksetaria mobile

The Ksetaria app for iOS and Android: Expo (SDK 58) + React Native + TypeScript,
with Expo Router. It talks to the same API (`../ksetaria-api`) and Firebase
project (`quextoria`) as the website (`../ksetaria-web`).

## Set up

```bash
npm install
cp .env.example .env.local   # then fill in the Firebase values from ksetaria-web/.env
```

## Run

Start the local API first (`npm run dev` in `../ksetaria-api`, port 5176). Then:

```bash
npx expo run:ios       # builds a development build and opens the iOS Simulator (needs Xcode)
npx expo run:android   # same for the Android emulator (needs Android Studio)
npx expo start         # dev server only, once a development build is installed
```

## Which API it calls

`src/config/env.ts` decides:

| Build | API |
| --- | --- |
| Development (`__DEV__`) | Local API on port 5176: `localhost` on the iOS Simulator, `10.0.2.2` on the Android emulator, the Mac's LAN address on a phone |
| Release | Production, `https://quextoria-api-45030904551.asia-southeast1.run.app` |
| `EXPO_PUBLIC_API_URL` set | That URL, in any build |

The local API reads and writes the live `quextoria` Firestore project; there is
no emulator.

## What's here

| Path | What |
| --- | --- |
| `src/app/sign-in.tsx` | Email or username + password, as on the web (`/api/auth/resolve-login`, Firebase sign-in, `/api/auth/session`) |
| `src/app/(tabs)/index.tsx` | Today: the day's daily logs by category, day navigation, quick status change |
| `src/app/log/[id].tsx` | Create (`id = new`) or edit/delete a daily log |
| `src/app/(tabs)/profile.tsx` | Rank, XP progress, Ksetral Coins, plan, sign out |
| `src/auth/AuthProvider.tsx` | Firebase session (persisted in AsyncStorage) and the Ksetaria user/profile |
| `src/lib/api.ts` | REST client; every call carries the Firebase ID token |
| `src/lib/dailyLogs.ts`, `src/lib/rank.ts` | Ported from the web app so sorting, labels and rank maths match |
| `src/theme.ts` | Noir theme colours from `ksetaria-web/src/styles/themes/noir` |

## Not done yet

- **Google sign-in** shows a "coming soon" alert. It needs iOS and Android
  OAuth clients in the Firebase project (download `GoogleService-Info.plist` /
  `google-services.json`), the `@react-native-google-signin/google-signin`
  module in a development build, and `signInWithCredential` with a
  `GoogleAuthProvider` credential, then the same `/api/auth/session` and
  `/api/auth/google/complete-signup` steps as the web.
- Sign-up and password reset open ksetaria.com in the browser.
- The avatar from the avatar creator is not drawn; the profile shows an
  uploaded picture or the default icon.
- Reminders, notes, routines, calendar, familiar chat, insights and Pro
  billing.
