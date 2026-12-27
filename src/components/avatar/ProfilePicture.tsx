import { Image } from 'expo-image';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { hasAvatar } from '@/lib/avatar/model';
import type { Profile } from '@/lib/types';

import { AvatarFigure } from './AvatarFigure';

/*
 * The profile picture, as ksetaria-web's ProfileAvatar chooses it: the avatar
 * from the avatar creator first, animated and framed as a head-and-shoulders
 * portrait on its pale backdrop, filling the circle; then an uploaded or
 * Google picture; then the default icon.
 */

export function pictureSource(picture: string | undefined) {
  const url = String(picture ?? '').trim();
  if (/^https?:\/\//.test(url) || url.startsWith('data:image/')) return { uri: url };
  return require('@/assets/images/default-profile-icon.jpg');
}

export function ProfilePicture({
  profile,
  size,
  animated = true,
  style,
  accessibilityLabel = 'Profile',
}: {
  profile: Profile | null | undefined;
  size: number;
  animated?: boolean;
  /** The circle: its border, shadow and background. It clips the picture. */
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const circle = { width: size, height: size, borderRadius: size / 2, overflow: 'hidden' as const };
  if (hasAvatar(profile?.avatar)) {
    // The figure fills the circle inside any border it has.
    return (
      <View style={[circle, style, { backgroundColor: '#c7d2fe' }]}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <AvatarFigure
            avatar={profile.avatar}
            size={{ width: size, height: size }}
            framing="portrait"
            dressed
            animated={animated}
            backdrop
            accessibilityLabel={accessibilityLabel}
          />
        </View>
      </View>
    );
  }
  return (
    <View style={[circle, style]}>
      <Image
        source={pictureSource(profile?.profilePicture)}
        style={{ width: '100%', height: '100%' }}
        contentFit="cover"
        accessibilityLabel={accessibilityLabel}
      />
    </View>
  );
}
