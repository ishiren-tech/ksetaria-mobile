import { useState, type ComponentProps } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Pressable } from '@/components/Pressable';
import { useSignedInUser } from '@/auth/AuthProvider';
import { CardTextInput, EMPTY_DISPLAY, glassColors } from '@/components/app/GlassCard';
import { SelectField, type SelectOption } from '@/components/app/HeaderControls';
import {
  FullPageModal,
  FullPageScreen,
  PageBanner,
  PageHeaderIcon,
  usePageBottomPadding,
} from '@/components/app/FullPage';
import { ProfilePicture } from '@/components/avatar/ProfilePicture';
import { DateField } from '@/components/DateField';
import { Icon, Text } from '@/components/ui';
import { toProfileUpdate, type ProfileUpdate } from '@/lib/api';
import { useProfile, useSaveProfile } from '@/lib/queries';
import { getRankFullLabel, getRankProgress, getRankTier } from '@/lib/rank';
import type { Profile, User } from '@/lib/types';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * ksetaria-web's ProfileCard, opened from the drawer's avatar: a grey banner
 * fading down behind the avatar, the nickname, username, rank pill and XP
 * bar, then the details in two columns, each with its icon. The pencil turns
 * the details into fields; Save sends them to the API.
 */

type IconNames = Pick<ComponentProps<typeof Icon>, 'ios' | 'android'>;
type FieldKey = keyof Omit<ProfileUpdate, 'profilePicture'> | 'email';

const FIELDS: {
  key: FieldKey;
  label: string;
  icon: IconNames;
  kind?: 'date' | 'gender' | 'phone';
  editable: boolean;
}[] = [
  {
    key: 'fullname',
    label: 'Full name',
    icon: { ios: 'person', android: 'person' },
    editable: true,
  },
  {
    key: 'nickname',
    label: 'Nickname',
    icon: { ios: 'at', android: 'alternate_email' },
    editable: true,
  },
  {
    key: 'dateOfBirth',
    label: 'Date of birth',
    icon: { ios: 'birthday.cake', android: 'cake' },
    kind: 'date',
    editable: true,
  },
  {
    key: 'gender',
    label: 'Gender',
    icon: { ios: 'person.crop.circle', android: 'account_circle' },
    kind: 'gender',
    editable: true,
  },
  { key: 'email', label: 'Email', icon: { ios: 'envelope', android: 'mail' }, editable: false },
  {
    key: 'contactNumber',
    label: 'Contact number',
    icon: { ios: 'phone', android: 'call' },
    kind: 'phone',
    editable: true,
  },
  {
    key: 'address',
    label: 'Address',
    icon: { ios: 'mappin.and.ellipse', android: 'location_on' },
    editable: true,
  },
  {
    key: 'city',
    label: 'City',
    icon: { ios: 'building.2', android: 'location_city' },
    editable: true,
  },
  { key: 'country', label: 'Country', icon: { ios: 'globe', android: 'public' }, editable: true },
  {
    key: 'postalCode',
    label: 'Postal code',
    icon: { ios: 'number', android: 'tag' },
    editable: true,
  },
];

const GENDER_LABEL: Record<number, string> = {
  0: 'Unspecified',
  1: 'Female',
  2: 'Male',
  3: 'Other',
  4: 'Prefer not to say',
};
const GENDER_OPTIONS: SelectOption<number>[] = Object.entries(GENDER_LABEL).map(
  ([value, label]) => ({
    value: Number(value),
    label,
  })
);

const show = (value: unknown) => String(value ?? '').trim() || EMPTY_DISPLAY;

function validate(values: ProfileUpdate) {
  if (!values.fullname.trim()) return 'Enter a full name.';
  if (!values.nickname.trim()) return 'Enter a nickname.';
  if (values.dateOfBirth && !/^\d{2}-\d{2}-\d{4}$/.test(values.dateOfBirth)) {
    return 'Date of birth must be in DD-MM-YYYY format.';
  }
  return '';
}

const pad = (value: number) => String(value).padStart(2, '0');
const toDmy = (date: Date) =>
  `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;
function fromDmy(value: string) {
  const match = value.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  return match ? new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1])) : null;
}

export function ProfilePopup({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    // It slides up over the app and fills the screen, the app frosted behind it.
    <FullPageModal visible={visible} onClose={onClose}>
      {/* Mounted while open only, so the card always opens to the details, not a half-done edit. */}
      <ProfileContent onClose={onClose} />
    </FullPageModal>
  );
}

function ProfileContent({ onClose }: { onClose: () => void }) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  const { user } = useSignedInUser();
  const insets = useSafeAreaInsets();
  const bottomPadding = usePageBottomPadding(24);
  const profileQuery = useProfile();
  const profile = profileQuery.data;
  const save = useSaveProfile();
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState<ProfileUpdate>(() => toProfileUpdate(profile));
  const [error, setError] = useState('');

  function startEdit() {
    setValues(toProfileUpdate(profile));
    setError('');
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
    setError('');
  }

  function update<K extends keyof ProfileUpdate>(key: K, value: ProfileUpdate[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setError('');
  }

  function submit() {
    const problem = validate(values);
    if (problem) return setError(problem);
    const payload = Object.fromEntries(
      Object.entries(values).map(([key, value]) => [
        key,
        typeof value === 'string' ? value.trim() : value,
      ])
    ) as ProfileUpdate;
    save.mutate(payload, {
      onSuccess: () => setEditing(false),
      onError: (caught) => setError(caught.message || 'Unable to save profile.'),
    });
  }

  const saving = save.isPending;

  return (
    <FullPageScreen
      label={editing ? 'Edit profile' : 'Profile'}
      actions={
        <>
          {editing ? null : (
            <PageHeaderIcon ios="pencil" android="edit" label="Edit profile" onPress={startEdit} />
          )}
          <PageHeaderIcon
            ios="xmark"
            android="close"
            label={editing ? 'Cancel edit' : 'Close profile'}
            onPress={editing ? cancelEdit : onClose}
            disabled={saving}
          />
        </>
      }>
      <ScrollView
        contentContainerStyle={[styles.body, bottomPadding]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <Hero profile={profile} user={user} insetTop={insets.top} />

        <View style={styles.details}>
          {FIELDS.map((field) => (
            <View key={field.key} style={[styles.field, editing && styles.fieldEditing]}>
              <View style={styles.fieldIcon}>
                <Icon {...field.icon} size={16} color={light ? '#475569' : '#ffffff'} />
              </View>
              <View style={styles.fieldCopy}>
                <Text style={styles.fieldLabel}>{field.label}</Text>
                {editing && field.editable && field.key !== 'email' ? (
                  <FieldInput field={field} values={values} onChange={update} disabled={saving} />
                ) : (
                  <Text style={styles.fieldValue}>{displayValue(field.key, profile, user)}</Text>
                )}
              </View>
            </View>
          ))}
        </View>

        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        {profileQuery.isError && !error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {profileQuery.error.message}
          </Text>
        ) : null}

        {editing ? (
          <View style={styles.bottomActions}>
            <CardButton label="Cancel" tone="ghost" onPress={cancelEdit} disabled={saving} />
            <CardButton label={saving ? 'Saving…' : 'Save'} onPress={submit} disabled={saving} />
          </View>
        ) : null}
      </ScrollView>
    </FullPageScreen>
  );
}

function displayValue(key: FieldKey, profile: Profile | undefined, user: User) {
  if (key === 'email') return show(profile?.email || user.email);
  if (key === 'gender') return GENDER_LABEL[Number(profile?.gender) || 0] ?? EMPTY_DISPLAY;
  return show(profile?.[key]);
}

function Hero({
  profile,
  user,
  insetTop,
}: {
  profile: Profile | undefined;
  user: User;
  insetTop: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const username = String(user.userName ?? '').trim();
  const nickname = String(profile?.nickname ?? '').trim();
  const displayName = nickname || username || EMPTY_DISPLAY;
  const progress = getRankProgress(profile?.experience ?? 0);
  const tier = getRankTier(progress.rank);

  return (
    <View style={[styles.hero, { paddingTop: HERO_TOP + insetTop }]}>
      <PageBanner />
      <ProfilePicture
        profile={profile}
        size={112}
        style={styles.avatarWrap}
        accessibilityLabel={profile?.fullname || 'Profile'}
      />
      <Text style={styles.displayName} accessibilityRole="header">
        {displayName}
      </Text>
      {username && username !== displayName ? (
        <Text style={styles.username}>{username}</Text>
      ) : null}
      <View
        style={[styles.rankPill, { backgroundColor: tier.background, borderColor: tier.border }]}>
        <Icon ios="leaf" android="eco" size={15} color={tier.text} />
        <Text style={[styles.rankText, { color: tier.text }]}>
          {getRankFullLabel(progress.rank)}
        </Text>
      </View>
      <View style={styles.xp}>
        <View style={styles.xpLabels}>
          <Text style={styles.xpLabel}>{progress.xp.toLocaleString()} XP</Text>
          <Text style={styles.xpLabel}>
            {progress.isMaxRank
              ? 'Max rank reached'
              : `${progress.xpToNext.toLocaleString()} XP to next rank`}
          </Text>
        </View>
        <View
          style={styles.xpTrack}
          accessibilityRole="progressbar"
          accessibilityLabel="Rank progress"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(progress.progress * 100) }}>
          <View style={[styles.xpFill, { width: `${Math.round(progress.progress * 100)}%` }]} />
        </View>
      </View>
    </View>
  );
}

function FieldInput({
  field,
  values,
  onChange,
  disabled,
}: {
  field: (typeof FIELDS)[number];
  values: ProfileUpdate;
  onChange: <K extends keyof ProfileUpdate>(key: K, value: ProfileUpdate[K]) => void;
  disabled: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  if (field.kind === 'gender') {
    return (
      <SelectField
        variant="card"
        value={values.gender}
        options={GENDER_OPTIONS}
        onChange={(gender) => onChange('gender', gender)}
        accessibilityLabel={field.label}
        placeholder="Select gender"
      />
    );
  }
  if (field.kind === 'date') {
    const date = fromDmy(values.dateOfBirth);
    return (
      <View style={styles.dateRow}>
        <DateField
          value={date ?? new Date(2000, 0, 1)}
          minimumDate={new Date(1900, 0, 1)}
          maximumDate={new Date()}
          onChange={(next) => onChange('dateOfBirth', toDmy(next))}
          webValue={values.dateOfBirth}
          webPlaceholder="DD-MM-YYYY"
          onWebChange={(text) => onChange('dateOfBirth', text)}
        />
        {date ? null : <Text style={styles.notSet}>Not set</Text>}
      </View>
    );
  }
  const key = field.key as Exclude<keyof ProfileUpdate, 'gender'>;
  return (
    <CardTextInput
      value={values[key]}
      onChangeText={(text) => onChange(key, text)}
      editable={!disabled}
      keyboardType={field.kind === 'phone' ? 'phone-pad' : 'default'}
      autoComplete="off"
      style={styles.input}
    />
  );
}

function CardButton({
  label,
  onPress,
  disabled,
  tone = 'primary',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'primary' | 'ghost';
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        tone === 'ghost' ? styles.ghost : styles.primary,
        pressed && (tone === 'ghost' ? styles.ghostPressed : styles.primaryPressed),
        disabled && styles.disabled,
      ]}>
      <Text style={[styles.buttonText, tone !== 'ghost' && styles.buttonTextPrimary]}>{label}</Text>
    </Pressable>
  );
}

const BODY_PAD_X = 20;
const BODY_PAD_TOP = 52;

/** Room above the picture, under the status bar: enough to clear the buttons. */
const HERO_TOP = 44;

const makeStyles = (palette: Palette) => {
  const glass = glassColors(palette);
  const light = palette.name === 'light';
  return StyleSheet.create({
    // Grows to the page's height, so the details card can take the rest of it.
    body: {
      flexGrow: 1,
      gap: 20,
      paddingTop: BODY_PAD_TOP,
      paddingHorizontal: BODY_PAD_X,
      paddingBottom: 24,
    },

    // The banner meets the page's edges and reaches up behind the buttons.
    hero: {
      alignItems: 'center',
      marginTop: -BODY_PAD_TOP,
      marginHorizontal: -BODY_PAD_X,
      paddingHorizontal: BODY_PAD_X,
      paddingTop: 76,
    },
    avatarWrap: {
      borderWidth: 3,
      borderColor: 'rgba(9, 14, 30, 0.92)',
      boxShadow: '0 0 0 4px rgba(156, 163, 175, 0.32), 0 10px 24px rgba(3, 7, 18, 0.45)',
      backgroundColor: '#f5f5f5',
      overflow: 'hidden',
      marginBottom: 13.6,
    },
    displayName: {
      fontFamily: fonts.bold,
      fontSize: 25.6,
      lineHeight: 31,
      textAlign: 'center',
      color: palette.text,
    },
    username: {
      marginTop: 3.2,
      fontFamily: fonts.medium,
      fontSize: 13.8,
      textAlign: 'center',
      color: light ? 'rgba(71, 85, 105, 0.9)' : 'rgba(148, 163, 184, 0.9)',
    },
    rankPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6.4,
      marginTop: 10.4,
      paddingVertical: 4.8,
      paddingHorizontal: 12,
      borderRadius: 999,
      borderWidth: 1,
    },
    rankText: { fontFamily: fonts.semibold, fontSize: 14.7 },
    xp: { alignSelf: 'stretch', maxWidth: 352, marginTop: 13.6 },
    xpLabels: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 7.2 },
    xpLabel: {
      fontFamily: fonts.medium,
      fontSize: 13.1,
      color: light ? 'rgba(71, 85, 105, 0.92)' : 'rgba(148, 163, 184, 0.92)',
    },
    xpTrack: {
      height: 8,
      borderRadius: 999,
      overflow: 'hidden',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
    },
    xpFill: {
      height: '100%',
      borderRadius: 999,
      experimental_backgroundImage: 'linear-gradient(90deg, rgb(124, 58, 237) 0%, #a78bfa 100%)',
    },

    // Two columns, as the web's details grid keeps them on a phone too.
    // Takes the rest of the page, its rows spread down it.
    details: {
      flexGrow: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignContent: 'space-around',
      rowGap: 28,
      columnGap: 16,
      paddingVertical: 28,
      paddingHorizontal: 16,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: light ? 'rgba(148, 163, 184, 0.45)' : 'rgba(209, 213, 219, 0.3)',
      backgroundColor: light ? 'rgba(248, 250, 252, 0.9)' : 'rgba(17, 24, 39, 0.55)',
    },
    field: { width: '47%', flexGrow: 1, flexDirection: 'row', gap: 10.4 },
    // A phone's half column is too narrow for a field and the date picker, so editing takes the full width.
    fieldEditing: { width: '100%' },
    fieldIcon: {
      width: 38.4,
      minHeight: 38.4,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: 'rgba(156, 163, 175, 0.24)',
      backgroundColor: 'rgba(156, 163, 175, 0.1)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    fieldCopy: { flex: 1, minWidth: 0, gap: 3.5 },
    fieldLabel: {
      fontFamily: fonts.regular,
      fontSize: 10.9,
      lineHeight: 13,
      letterSpacing: 0.76,
      textTransform: 'uppercase',
      color: light ? '#64748b' : '#9ca3af',
    },
    fieldValue: { fontFamily: fonts.medium, fontSize: 15.4, lineHeight: 20.7, color: palette.text },
    input: { minHeight: 37.6, paddingVertical: 7.2, paddingHorizontal: 10.4, fontSize: 14.4 },
    dateRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
    notSet: { fontFamily: fonts.regular, fontSize: 12, color: glass.placeholder },

    error: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: light ? '#dc2626' : '#fca5a5',
    },
    bottomActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10.4, paddingTop: 5.6 },
    button: {
      minHeight: 40,
      paddingHorizontal: 16,
      borderRadius: 10,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primary: { borderColor: 'transparent', backgroundColor: palette.action },
    primaryPressed: { backgroundColor: palette.actionPressed },
    ghost: {
      borderColor: light ? 'rgba(15, 23, 42, 0.17)' : 'rgba(255, 255, 255, 0.2)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.051)' : 'rgba(255, 255, 255, 0.06)',
    },
    ghostPressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
    },
    disabled: { opacity: 0.6 },
    buttonText: { fontFamily: fonts.semibold, fontSize: 14, color: palette.text },
    buttonTextPrimary: { color: palette.onAction },
  });
};
