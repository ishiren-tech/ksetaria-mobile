import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { FormatAction } from '@/lib/notes';
import { useTheme } from '@/lib/themeContext';

import NoteRichEditor, {
  type FormatState,
  type NoteEditorLook,
  type NoteRichEditorHandle,
} from './NoteRichEditor';

export type { FormatState, NoteRichEditorHandle };

const NO_PADDING = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * The note's rich editor (a web view running the website's editor), themed
 * for the app. It fills the space it is given and scrolls inside it.
 */
export function NoteEditor({
  ref,
  value,
  onChange,
  placeholder = 'Write a note...',
  editable = true,
  autoFocus = false,
  startWith,
  onReady,
  onFormatState,
  fontSize = 15,
  lineHeight = 21,
  color,
  padding = NO_PADDING,
  style,
}: {
  ref?: Ref<NoteRichEditorHandle>;
  value: string;
  onChange: (markdown: string) => void;
  placeholder?: string;
  editable?: boolean;
  autoFocus?: boolean;
  startWith?: FormatAction | null;
  onReady?: () => void;
  onFormatState?: (state: FormatState) => void;
  fontSize?: number;
  lineHeight?: number;
  /** The text's colour, when not the theme's own. */
  color?: string;
  padding?: NoteEditorLook['padding'];
  style?: StyleProp<ViewStyle>;
}) {
  const palette = useTheme();
  // The web view starts once its space is known: laid out at no height, it
  // would load into nothing (and dev builds flag it).
  const [sized, setSized] = useState(false);
  // The DOM component's handle also reaches the web view's own methods.
  const web = useRef<NoteRichEditorHandle & { requestFocus?: () => void }>(null);

  // Focus inside the page alone leaves the keyboard down: the web view itself
  // has to become the focused view first.
  function focus() {
    web.current?.requestFocus?.();
    web.current?.focus();
  }

  useImperativeHandle(ref, () => ({
    focus,
    blur: () => web.current?.blur(),
    format: (action) => {
      web.current?.requestFocus?.();
      web.current?.format(action);
    },
  }));

  const light = palette.name === 'light';
  const look: NoteEditorLook = {
    text: color ?? palette.text,
    placeholder: palette.textDim,
    accent: palette.accent,
    check: light ? 'rgba(51, 65, 85, 0.6)' : 'rgba(226, 232, 240, 0.55)',
    checkDone: light ? '#15803d' : '#86efac',
    checkTick: light ? '#ffffff' : '#0f172a',
    scheme: palette.name,
    fontSize,
    lineHeight,
    padding,
  };

  return (
    <View
      style={[styles.frame, style]}
      onLayout={(event) => {
        if (event.nativeEvent.layout.height > 0) setSized(true);
      }}>
      {sized ? (
        <NoteRichEditor
          ref={web}
          // URL-encoded on the way in: the web view's first props are pasted
          // unescaped into a JavaScript template string, where a note's line
          // breaks (or a backtick) break the page before the editor starts.
          encodedValue={encodeURIComponent(value)}
          onChange={onChange}
          placeholder={placeholder}
          editable={editable}
          autoFocus={autoFocus}
          startWith={startWith ?? null}
          onReady={() => {
            if (autoFocus) focus();
            onReady?.();
          }}
          onFormatState={onFormatState}
          look={look}
          dom={{
            // react-native-webview, for focusing without a tap on the page:
            // the editor opens with the keyboard already rising.
            useExpoDOMWebView: false,
            keyboardDisplayRequiresUserAction: false,
            hideKeyboardAccessoryView: true,
            // The editor scrolls inside; the page itself stays put.
            scrollEnabled: false,
            bounces: false,
            automaticallyAdjustContentInsets: false,
            contentInsetAdjustmentBehavior: 'never',
            showsVerticalScrollIndicator: false,
            webviewDebuggingEnabled: __DEV__,
            style: styles.web,
            containerStyle: styles.web,
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, minHeight: 0 },
  web: { flex: 1, backgroundColor: 'transparent' },
});
