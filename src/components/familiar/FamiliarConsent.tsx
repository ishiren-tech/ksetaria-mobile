import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Text } from '@/components/ui';
import {
  FAMILIAR_CONSENT_BODY,
  FAMILIAR_CONSENT_CHANGE,
  FAMILIAR_CONSENT_TITLE,
  useFamiliarConsent,
} from '@/lib/familiarConsent';
import { useThemedStyles } from '@/lib/themeContext';
import { fonts, type Palette } from '@/theme';

/** Asks, in the message field's place, before anything goes to OpenAI. */
export function FamiliarConsent({ onDecline }: { onDecline: () => void }) {
  const styles = useThemedStyles(makeStyles);
  const consent = useFamiliarConsent();
  const [error, setError] = useState('');

  function allow() {
    setError('');
    consent
      .set(true)
      .catch((caught) =>
        setError(caught instanceof Error ? caught.message : 'Could not save your choice.')
      );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title} accessibilityRole="header">
        {FAMILIAR_CONSENT_TITLE}
      </Text>
      <Text style={styles.body}>{FAMILIAR_CONSENT_BODY}</Text>
      <Text style={styles.body}>{FAMILIAR_CONSENT_CHANGE}</Text>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      <View style={styles.buttons}>
        <Pressable
          onPress={onDecline}
          disabled={consent.isSaving}
          accessibilityRole="button"
          style={({ pressed }) => [styles.button, styles.decline, pressed && styles.pressed]}>
          <Text style={styles.declineText}>Not now</Text>
        </Pressable>
        <Pressable
          onPress={allow}
          disabled={consent.isSaving}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.button,
            styles.allow,
            (pressed || consent.isSaving) && styles.pressed,
          ]}>
          <Text style={styles.allowText}>{consent.isSaving ? 'Saving…' : 'Allow'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    card: {
      marginHorizontal: 14,
      marginBottom: 8,
      padding: 18,
      gap: 8,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.12)',
      backgroundColor: light ? 'rgba(255, 255, 255, 0.92)' : 'rgba(17, 19, 32, 0.92)',
    },
    title: { fontFamily: fonts.bold, fontSize: 17, color: light ? '#1e293b' : '#f1f5f9' },
    body: {
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 20,
      color: light ? '#475569' : '#cbd5e1',
    },
    error: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: light ? '#dc2626' : '#fca5a5',
    },
    buttons: { flexDirection: 'row', gap: 10, marginTop: 6 },
    button: {
      flex: 1,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: { opacity: 0.7 },
    decline: {
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.2)',
    },
    declineText: { fontFamily: fonts.medium, fontSize: 15, color: light ? '#334155' : '#e2e8f0' },
    allow: { backgroundColor: light ? '#475569' : '#64748b' },
    allowText: { fontFamily: fonts.medium, fontSize: 15, color: '#ffffff' },
  });
};
