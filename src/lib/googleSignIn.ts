import { Platform, TurboModuleRegistry } from 'react-native';

/*
 * Google's own sign-in sheet (@react-native-google-signin/google-signin), for
 * an ID token Firebase accepts: the same Google sign-in the website offers
 * (ksetaria-web/src/utils/auth/googleAuth.js), by the phone's native sheet
 * rather than a popup. See README "Google sign-in" for setting it up.
 *
 * The library is loaded only when it is used, and only if the build has its
 * native part: importing it into a build without one throws at once.
 */

const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() ?? '';
const IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() ?? '';

/** Shown when the client IDs or the native module are missing. */
export const GOOGLE_NOT_SET_UP_MESSAGE =
  'Google sign-in is not set up in this version of the app yet. Sign in with your Ksetaria email or username and password.';

type GoogleSignInModule = typeof import('@react-native-google-signin/google-signin');

let loaded: Promise<GoogleSignInModule> | null = null;

/** Whether this build can show Google's sign-in sheet. */
export function isGoogleSignInSetUp() {
  return (
    Platform.OS !== 'web' &&
    Boolean(WEB_CLIENT_ID) &&
    (Platform.OS !== 'ios' || Boolean(IOS_CLIENT_ID)) &&
    TurboModuleRegistry.get('RNGoogleSignin') != null
  );
}

async function googleSignIn(): Promise<GoogleSignInModule> {
  if (!isGoogleSignInSetUp()) throw new Error(GOOGLE_NOT_SET_UP_MESSAGE);
  loaded ??= import('@react-native-google-signin/google-signin').then((module) => {
    module.GoogleSignin.configure({
      // The web client's ID makes Google sign the ID token for Firebase.
      webClientId: WEB_CLIENT_ID,
      iosClientId: IOS_CLIENT_ID || undefined,
    });
    return module;
  });
  return loaded;
}

/**
 * Shows Google's account chooser and resolves to the chosen account's ID
 * token, or to null if the person closed it.
 */
export async function getGoogleIdToken(): Promise<string | null> {
  const { GoogleSignin, isCancelledResponse, isErrorWithCode, statusCodes } = await googleSignIn();
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    // Signed out of Google first, so the chooser always asks which account
    // (the website's prompt: 'select_account').
    await GoogleSignin.signOut().catch(() => null);
    const response = await GoogleSignin.signIn();
    if (isCancelledResponse(response)) return null;
    const token = response.data.idToken;
    if (!token) throw new Error('Google did not return a sign-in token. Please try again.');
    return token;
  } catch (error) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.SIGN_IN_CANCELLED) return null;
      if (error.code === statusCodes.IN_PROGRESS) return null;
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error('Google Play services are not available on this device.');
      }
    }
    throw error;
  }
}

/** Forgets the Google account on the phone too, as the app signs out. */
export async function signOutOfGoogle() {
  if (!loaded) return;
  const { GoogleSignin } = await loaded;
  await GoogleSignin.signOut().catch(() => null);
}
