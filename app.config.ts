import type { ConfigContext, ExpoConfig } from 'expo/config';

/*
 * app.json, plus Google sign-in's native setup once its iOS client is known.
 *
 * The Google Sign-In config plugin needs the iOS OAuth client's URL scheme
 * (its client ID reversed) and refuses to build without one, so it is added
 * only when EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID is set (.env.local). Without it
 * the app still builds, and its Google buttons say Google sign-in isn't set up.
 */

/** "123-abc.apps.googleusercontent.com" -> "com.googleusercontent.apps.123-abc" */
function reversedClientId(clientId: string) {
  return clientId.split('.').reverse().join('.');
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();
  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      ...(iosClientId
        ? [
            [
              '@react-native-google-signin/google-signin',
              { iosUrlScheme: reversedClientId(iosClientId) },
            ] as [string, Record<string, string>],
          ]
        : []),
    ],
  } as ExpoConfig;
};
