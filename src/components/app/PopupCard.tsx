import type { ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Pressable } from '@/components/Pressable';
import { Icon, Text } from '@/components/ui';
import { fonts, radius, space, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/**
 * A card over a dimmed page, as the web opens Profile, Settings and the
 * Adventurer Pass from the drawer rather than navigating to them.
 */
export function PopupCard({
  visible,
  title,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={`Close ${title}`}
        />
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']} pointerEvents="box-none">
          <View style={styles.card}>
            <View style={styles.header}>
              <Text style={styles.title}>{title}</Text>
              <Pressable
                onPress={onClose}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={({ pressed }) => [styles.close, pressed && styles.closePressed]}>
                <Icon ios="xmark" android="close" size={16} color={palette.textMuted} />
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
              {children}
            </ScrollView>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: light ? 'rgba(15, 23, 42, 0.165)' : 'rgba(0, 0, 0, 0.55)',
    },
    safe: { flex: 1, justifyContent: 'center', paddingHorizontal: space.lg },
    card: {
      maxHeight: '90%',
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.backgroundRaised,
      boxShadow: '0 18px 36px rgba(0, 0, 0, 0.35)',
      overflow: 'hidden',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space.lg,
      paddingTop: space.lg,
      paddingBottom: space.sm,
    },
    title: { fontFamily: fonts.bold, fontSize: 18, color: palette.accentText },
    close: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: palette.surface,
    },
    closePressed: { backgroundColor: palette.surfaceStrong },
    body: { padding: space.lg, paddingTop: space.sm, gap: space.lg },
  });
};
