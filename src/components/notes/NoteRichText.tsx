import { Fragment, useState } from 'react';
import { Text as RNText, StyleSheet, View, type TextStyle } from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Icon, Text } from '@/components/ui';
import { fonts, type Palette } from '@/theme';
import { parseInline, parseNote, type NoteBlock } from '@/lib/notes';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * A note's markdown drawn as text, after ksetaria-web's NoteRichText: bold,
 * italic, bulleted and numbered lists, and checklists whose boxes can be
 * ticked when `onToggleCheck` is given. Built from elements, never markup.
 */

/** Plain RN Text, so each span inherits its block's size and colour. */
function Inline({ text }: { text: string }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <>
      {parseInline(text).map((part, index) =>
        part.type === 'bold' ? (
          <RNText key={index} style={styles.bold}>
            {part.text}
          </RNText>
        ) : part.type === 'italic' ? (
          <RNText key={index} style={styles.italic}>
            {part.text}
          </RNText>
        ) : (
          <Fragment key={index}>{part.text}</Fragment>
        )
      )}
    </>
  );
}

function Block({
  block,
  textStyle,
  firstCheckIndex,
  onToggleCheck,
  numberOfLines,
}: {
  block: NoteBlock;
  textStyle: TextStyle;
  firstCheckIndex: number;
  onToggleCheck?: (index: number) => void;
  numberOfLines?: number;
}) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  const lineHeight = Number(textStyle.lineHeight) || 20;

  if (block.kind === 'blank') return <Text style={textStyle}> </Text>;

  if (block.kind === 'checklist') {
    return (
      <View style={styles.list}>
        {block.items.map((item, index) => {
          const box = (
            <Icon
              ios={item.checked ? 'checkmark' : 'square'}
              android={item.checked ? 'check' : 'check_box_outline_blank'}
              size={13}
              color={
                item.checked
                  ? light
                    ? '#15803d'
                    : '#86efac'
                  : light
                    ? 'rgba(51, 65, 85, 0.6)'
                    : 'rgba(226, 232, 240, 0.55)'
              }
            />
          );
          return (
            <View key={index} style={styles.check}>
              <View style={[styles.checkBox, { height: lineHeight }]}>
                {onToggleCheck ? (
                  <Pressable
                    onPress={() => onToggleCheck(firstCheckIndex + index)}
                    hitSlop={10}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: Boolean(item.checked) }}
                    accessibilityLabel={item.text}>
                    {box}
                  </Pressable>
                ) : (
                  box
                )}
              </View>
              <Text style={[textStyle, styles.flex, item.checked && styles.checked]}>
                <Inline text={item.text} />
              </Text>
            </View>
          );
        })}
      </View>
    );
  }

  if (block.kind === 'bullet' || block.kind === 'numbered') {
    return (
      <View style={styles.list}>
        {block.items.map((item, index) => (
          <View key={index} style={styles.listItem}>
            <Text style={[textStyle, styles.marker]}>
              {block.kind === 'numbered' ? `${index + 1}.` : '•'}
            </Text>
            <Text style={[textStyle, styles.flex]}>
              <Inline text={item.text} />
            </Text>
          </View>
        ))}
      </View>
    );
  }

  return (
    <Text style={textStyle} numberOfLines={numberOfLines}>
      {block.items.map((item, index) => (
        <Fragment key={index}>
          <Inline text={item.text} />
          {index < block.items.length - 1 ? '\n' : null}
        </Fragment>
      ))}
    </Text>
  );
}

export function NoteRichText({
  value,
  textStyle,
  onToggleCheck,
  maxHeight,
}: {
  value: string;
  textStyle: TextStyle;
  onToggleCheck?: (index: number) => void;
  /**
   * Room for a preview: the text that fits keeps whole lines, a paragraph
   * that runs past it is cut to the lines that fit, and anything else that
   * doesn't fit is hidden, so no line is ever cut through the middle.
   */
  maxHeight?: number;
}) {
  const styles = useThemedStyles(makeStyles);
  const blocks = parseNote(value);
  const lineHeight = Number(textStyle.lineHeight) || 20;
  const [layouts, setLayouts] = useState<Record<number, { y: number; height: number }>>({});
  // Checkboxes are numbered across the whole note, so each block is told how
  // many came before it.
  const offsets = blocks.reduce<number[]>((list, block, index) => {
    const before =
      index === 0
        ? 0
        : list[index - 1] +
          (blocks[index - 1].kind === 'checklist' ? blocks[index - 1].items.length : 0);
    return [...list, before];
  }, []);

  return (
    <View style={styles.rich}>
      {blocks.map((block, index) => {
        const limit = maxHeight ?? Infinity;
        const layout = maxHeight == null ? undefined : layouts[index];
        // Whole lines left from the block's top, which only earlier blocks
        // decide, so cutting this one never moves it.
        const room = layout ? Math.floor((limit - layout.y + 1) / lineHeight) : Infinity;
        const clamp = block.kind === 'paragraph' && room > 0 && room < Infinity;
        const overflows = layout != null && layout.y + layout.height > limit + 1;
        return (
          <View
            key={index}
            style={overflows && !clamp ? styles.hidden : undefined}
            onLayout={
              maxHeight == null
                ? undefined
                : (event) => {
                    const { y, height } = event.nativeEvent.layout;
                    setLayouts((current) =>
                      current[index]?.y === y && current[index]?.height === height
                        ? current
                        : { ...current, [index]: { y, height } }
                    );
                  }
            }>
            <Block
              block={block}
              textStyle={textStyle}
              firstCheckIndex={offsets[index]}
              onToggleCheck={onToggleCheck}
              numberOfLines={clamp ? room : undefined}
            />
          </View>
        );
      })}
    </View>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    rich: { gap: 7 },
    flex: { flex: 1 },
    hidden: { opacity: 0 },
    bold: { fontFamily: fonts.bold },
    italic: { fontStyle: 'italic' },
    list: { gap: 2 },
    listItem: { flexDirection: 'row', gap: 6, paddingLeft: 4 },
    marker: { minWidth: 12 },
    check: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
    checkBox: { justifyContent: 'center' },
    checked: {
      color: light ? 'rgba(51, 65, 85, 0.6)' : 'rgba(226, 232, 240, 0.55)',
      textDecorationLine: 'line-through',
    },
  });
};
