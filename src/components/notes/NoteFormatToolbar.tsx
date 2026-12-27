import { ScrollView, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Icon } from '@/components/ui';
import type { FormatAction } from '@/lib/notes';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import type { Palette } from '@/theme';

/*
 * The web's NoteFormatToolbar: bold, italic, bulleted and numbered lists and
 * checklists, for the notes' rich editor. Used by the
 * Notes page's composer and the Home note.
 */

const TOOLBAR: {
  action: FormatAction;
  label: string;
  ios: 'bold' | 'italic' | 'list.bullet' | 'list.number' | 'checklist';
  android:
    'format_bold' | 'format_italic' | 'format_list_bulleted' | 'format_list_numbered' | 'checklist';
}[] = [
  { action: 'bold', label: 'Bold', ios: 'bold', android: 'format_bold' },
  { action: 'italic', label: 'Italic', ios: 'italic', android: 'format_italic' },
  { action: 'bullet', label: 'Bulleted list', ios: 'list.bullet', android: 'format_list_bulleted' },
  {
    action: 'numbered',
    label: 'Numbered list',
    ios: 'list.number',
    android: 'format_list_numbered',
  },
  { action: 'checklist', label: 'Checklist', ios: 'checklist', android: 'checklist' },
];

export function NoteFormatToolbar({
  onFormat,
  disabled = false,
  bare = false,
  active,
  style,
}: {
  onFormat: (action: FormatAction) => void;
  disabled?: boolean;
  /** Just the tools, no frame of its own (Home's note card, which frames them). */
  bare?: boolean;
  /** Which tools apply where the caret is, shown lit. */
  active?: Partial<Record<FormatAction, boolean>>;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  return (
    <ScrollView
      horizontal
      // A tap on a tool must not take the focus, or the keyboard would drop.
      keyboardShouldPersistTaps="always"
      showsHorizontalScrollIndicator={false}
      style={[bare ? styles.toolbarBare : styles.toolbar, style]}
      contentContainerStyle={bare ? styles.toolbarBareContent : styles.toolbarContent}>
      {TOOLBAR.map((tool) => (
        <Pressable
          key={tool.action}
          onPress={() => onFormat(tool.action)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={tool.label}
          accessibilityState={{ selected: Boolean(active?.[tool.action]), disabled }}
          style={({ pressed }) => [
            styles.tool,
            (pressed || active?.[tool.action]) && styles.toolPressed,
          ]}>
          {({ pressed }) => (
            <Icon
              ios={tool.ios}
              android={tool.android}
              size={17}
              color={
                pressed || active?.[tool.action]
                  ? light
                    ? '#1e293b'
                    : '#ffffff'
                  : light
                    ? 'rgba(51, 65, 85, 0.72)'
                    : 'rgba(226, 232, 240, 0.72)'
              }
            />
          )}
        </Pressable>
      ))}
    </ScrollView>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    toolbar: {
      flexGrow: 0,
      borderWidth: 1,
      borderTopWidth: 0,
      borderColor: light ? 'rgba(15, 23, 42, 0.119)' : 'rgba(255, 255, 255, 0.14)',
      borderBottomLeftRadius: 10,
      borderBottomRightRadius: 10,
      backgroundColor: light ? 'rgba(15, 23, 42, 0.034)' : 'rgba(255, 255, 255, 0.04)',
    },
    toolbarContent: { gap: 2, padding: 5 },
    toolbarBare: { flexGrow: 0 },
    toolbarBareContent: { gap: 2 },
    tool: {
      width: 36,
      height: 36,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
    },
    toolPressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.085)' : 'rgba(255, 255, 255, 0.1)',
    },
  });
};
