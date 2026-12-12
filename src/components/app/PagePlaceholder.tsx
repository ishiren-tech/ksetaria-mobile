import { StyleSheet, View } from 'react-native';

import { Icon, Text } from '@/components/ui';
import { fonts, radius, space, type Palette } from '@/theme';

import { AppPage } from './AppPage';
import type { NavItem } from './nav';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/** A page whose port from the website has not been done yet. */
export function PagePlaceholder({ item, summary }: { item: NavItem; summary: string }) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <AppPage title={item.label}>
      <View style={styles.body}>
        <View style={styles.card}>
          <Icon ios={item.ios} android={item.android} size={28} color={palette.accentText} />
          <Text style={styles.title}>{item.label}</Text>
          <Text style={styles.summary}>{summary}</Text>
          <Text style={styles.note}>This page is next to be built to match the website.</Text>
        </View>
      </View>
    </AppPage>
  );
}

const makeStyles = (palette: Palette) => {
  return StyleSheet.create({
    body: { flex: 1, padding: space.lg, justifyContent: 'center' },
    card: {
      alignItems: 'center',
      gap: space.sm,
      padding: space.xl,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceGlass,
    },
    title: { fontFamily: fonts.bold, fontSize: 20, color: palette.text, marginTop: space.xs },
    summary: {
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 20,
      color: palette.textMuted,
      textAlign: 'center',
    },
    note: { fontFamily: fonts.medium, fontSize: 12, color: palette.textDim, marginTop: space.sm },
  });
};
