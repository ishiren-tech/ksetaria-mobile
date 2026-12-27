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

## Google sign-in

"Continue with Google" (sign-in and sign-up) shows Google's own account
chooser (`@react-native-google-signin/google-signin`), signs in to Firebase with
the token (`signInWithCredential`), then opens the Ksetaria session as the
website does (`src/lib/googleSignIn.ts`, `src/auth/useContinueWithGoogle.ts`).
Someone with no Ksetaria account yet chooses a username
(`src/app/(auth)/google-sign-up.tsx`, `/api/auth/google/complete-signup`).

It needs two OAuth client IDs from the Firebase project's Google Cloud console
(APIs & Services > Credentials), in `.env.local`:

1. `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`: the **Web client** Firebase made for
   Google sign-in ("Web client (auto created by Google Service)"). Google signs
   the token for it, which is what Firebase accepts.
2. `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`: an **iOS** OAuth client for bundle ID
   `com.ksetaria.app` (Create credentials > OAuth client ID > iOS, or add an
   iOS app in Firebase project settings).

`app.config.ts` registers the iOS client's URL scheme only when the iOS ID is
set, so **rebuild after setting it** (`npx expo run:ios`): a build without the
scheme cannot show Google's sheet. Until both are set, the Google buttons say
Google sign-in isn't set up. Android also needs the app's SHA-1 added to an
Android OAuth client in the same project.

## Home Screen widgets (iOS)

`expo-widgets` builds a widget extension (`ExpoWidgetsTarget`, app group
`group.com.ksetaria.app`) with **Today's Tasks** and **Today's Reminders**, in
small and medium sizes, and **Today** (medium only) (`src/widgets`): black, in
the Pixelify Sans pixel font, on one size scale (`TYPE`, kept the same in every
file). Tasks and Reminders have the familiar small (30 pt) in the top corner;
the small ones centre a big progress ring or reminder count in an 88 pt box
(`FEATURE`) over the widget's name, and the medium ones put an 8×8 pixel icon
before the title. Today shows the familiar big on the left, and beside her a
12-hour pixel clock, the day between sparkles (in the clock's font, so their
digits match), and two cards with pixel borders and stepped round corners:
Daily Tasks (done / total) and Reminders (today's count), with pixel-art icons
drawn as a few blocks (`pixelArt`), a little shorter than the label and count
beside them (`ICON_PIXEL`). The clock is a SwiftUI timer, the only time a widget
can tick between timeline entries: the app sends, for today and 3 days more, an entry whenever the timer must start again (at one
o'clock), gains a digit or turns AM/PM, and the widget clips the seconds off (its
font has square characters, so "h:mm" is a known width). Keep
entries and views few: every entry is drawn up front, and an iPhone (not the
simulator) blanks a widget that uses too much processor time or memory. Each layout is a `'widget'`
function run by the widget's own JavaScript engine, so it uses only what it
declares inside itself.

On the Lock Screen, Today's Tasks and Today's Reminders come round and wide, and
**Qurinoa** (`QurinoaWidget.tsx`, Lock Screen only) is the familiar by herself.
The wide ones name only the next task or reminder, with her in the corner. They
have no background, and iOS draws them in one colour over the wallpaper.

- `src/widgets/sync.ts` sends today's logs and reminders whenever they load or
  change (it uses the same queries as the pages), as a timeline running to
  midnight, so the next reminder and a new day move on while the app is closed.
  Signing out sets every widget back to "Open Ksetaria". Each send makes iOS
  draw the whole timeline again, so edits made together go as one (2 seconds
  after the last, or on leaving the app), a timeline that shows nothing new
  isn't sent, and the last entry is repeated 30 days on, as iOS keeps asking for
  more once a timeline has run out.
- `plugins/widgetFamiliar.swift` draws the familiar in the widgets, floating and
  blinking, from pixel-art pictures bundled into the extension
  (`assets/familiars/qurinoa/pixel`, a pixel of art to a pixel: eyes open, and
  closed for the blink). Layouts place her with the `familiar` modifier:
  `{ $type: 'familiar', pixel }`, `pixel` being the size of one of her pixels in
  points. A widget can't run an animation, only tick timers, so each pose is
  masked by timers in fonts that are a solid square for some seconds and blank
  for the rest (`KsetariaSwitch` and `KsetariaMask`, made by
  `node scripts/make-mask-font.js`). She switches between idle and floating, 4 of
  her pixels higher, every second, and blinks every four. With Reduce
  Motion, or on an always-on display, she holds still. The iOS 27.2 and 27.3
  simulators don't tick any widget's timers, so there she (and the clock) only moves
  when the page is drawn again: check the motion on an iPhone.
- `plugins/withWidgetFonts.js` bundles the fonts and the familiar into the widget extension (its
  Resources and its own `UIAppFonts`): widgets can't use the app's fonts. Layouts
  name them by PostScript name: `KsetariaPixel-Regular` / `KsetariaPixel-Bold`,
  Pixelify Sans with a 2 that doesn't look like an 8 and a 5 that doesn't look like an S, and
  `KsetariaClock-Regular` for the clock and date: Press Start 2P with a
  symmetrical 8 and a plain 1. `node scripts/make-digit-fonts.js` makes them into `assets/fonts`.
  It also makes `font({ family, size })` exactly that size in the widgets
  (`registerFixedFont`, added to the extension's entry file): otherwise iOS scales
  it by the iPhone's text size setting, twice, past the space laid out for it.
  Test widget changes on a simulator with larger text too
  (`xcrun simctl ui booted content_size extra-large`).
  A changed font needs `npx expo prebuild -p ios` and a native build. Keep the plugin listed before `expo-widgets` in app.json.
- `plugins/withOptimizedWidgets.js` turns on compiler optimisation for the widget
  extension in Release, which `expo-widgets` 58.0.34 leaves off. Also listed
  before `expo-widgets`.
- Raise `ios.buildNumber` in app.json (then `npx expo prebuild -p ios`) before
  every native install on an iPhone. iOS keeps drawn widgets with the path of
  their fonts, and each install moves the app: with the same build number it
  keeps the old drawings, can't find the fonts, and shows the widgets blank.
- In the Clear and Tinted Home Screen styles iOS swaps the black
  `containerBackground` for its own glass; the familiar keeps her colours there.
- Tapping Today's Tasks or Today's Reminders opens `ksetaria://daily-logs` or
  `ksetaria://reminders`. Today only shows its counts: a tap anywhere on it opens
  the app.
- Build-time previews (`ios.initialLayout`) are left out: the registry bundle
  that `expo-widgets` 58.0.34 builds for them fails (`__d is not defined`). The
  widget gallery shows the widgets once the app has run.
- After installing or upgrading `expo-widgets`, restart Metro with `--clear`:
  Babel only turns on its `'widget'` transform when the package is present.

## Not done yet

- Crash reports (backlog, December 2026): nothing tells us when the app crashes
  for someone. Needs a service such as Sentry, and an account with it. The error
  screen (`src/components/app/ErrorScreen.tsx`) is where a caught error would be
  sent from.
- Sign-up and password reset open ksetaria.com in the browser.
- The avatar from the avatar creator is not drawn; the profile shows an
  uploaded picture or the default icon.
- Reminders, notes, routines, calendar, familiar chat, insights and Pro
  billing.
