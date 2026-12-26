import { BlurView } from 'expo-blur';
import { useRef, useState, type ComponentRef } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { Pressable } from '@/components/Pressable';
import { Icon, Text } from '@/components/ui';
import { INBOX_BADGE_MAX } from '@/lib/inbox';
import { useTheme, useThemedStyles } from '@/lib/themeContext';
import { fonts, type Palette } from '@/theme';

/*
 * The controls a page puts in its header, after ksetaria-web's Navbar at
 * phone width (styles/shared/mobile.css .app-page-header--stacked-mobile,
 * themes/noir/app-page.css and custom-select.css): compact dropdown selects
 * that open a menu under themselves, the search field, and the square grey
 * add button.
 */

/** One option row: 8pt padding each side of an 18pt line (styles.option). */
const OPTION_HEIGHT = 36;
/** The rule and spacing above an option that starts a group. */
const DIVIDER_HEIGHT = 9;

export type SelectOption<T extends string | number> = {
  value: T;
  label: string;
  /** A rule above this option, starting a group of its own. */
  dividerBefore?: boolean;
  /** A dot of this colour before the label (a status). */
  color?: string;
};

/** Where on the screen the thing that opened a menu is. */
export type Anchor = { x: number; y: number; width: number; height: number };

/** The web's CustomSelect: a compact trigger and a menu that drops below it. */
export function SelectField<T extends string | number>({
  value,
  options,
  onChange,
  accessibilityLabel,
  placeholder = '',
  variant = 'header',
  style,
}: {
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  accessibilityLabel: string;
  /** Shown while the value matches no option (an optional field left unset). */
  placeholder?: string;
  /** 'card': the glass field look of the web's add/edit cards. */
  variant?: 'header' | 'card';
  style?: StyleProp<ViewStyle>;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const triggerRef = useRef<ComponentRef<typeof View>>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const selected = options.find((option) => option.value === value);

  function open() {
    triggerRef.current?.measureInWindow((x, y, width, height) =>
      setAnchor({ x, y, width, height })
    );
  }

  function choose(next: T) {
    setAnchor(null);
    if (next !== value) onChange(next);
  }

  return (
    <View style={style}>
      <Pressable
        ref={triggerRef}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel}: ${selected?.label ?? placeholder}`}
        style={({ pressed }) => [
          styles.trigger,
          variant === 'card' && styles.triggerCard,
          pressed && styles.triggerPressed,
        ]}>
        <Text
          style={[
            styles.triggerText,
            variant === 'card' && styles.triggerTextCard,
            !selected && styles.placeholder,
          ]}
          numberOfLines={1}>
          {selected?.label ?? placeholder}
        </Text>
        <Icon ios="chevron.down" android="expand_more" size={11} color={palette.text} />
      </Pressable>

      <SelectMenu
        anchor={anchor}
        value={value}
        options={options}
        onChoose={choose}
        onClose={() => setAnchor(null)}
      />
    </View>
  );
}

/**
 * The menu a select drops, under whatever opened it: a SelectField's trigger,
 * or a row's swipe action. Closed while `anchor` is null.
 */
export function SelectMenu<T extends string | number>({
  anchor,
  value,
  options,
  onChoose,
  onClose,
}: {
  anchor: Anchor | null;
  value: T;
  options: readonly SelectOption<T>[];
  onChoose: (value: T) => void;
  onClose: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const menuScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();

  // The menu is never narrower than a readable width, and stays on screen.
  // It drops below the trigger, or opens upward when there is more room
  // above, as the web's CustomSelect flips.
  const menuWidth = anchor ? Math.max(anchor.width, 160) : 0;
  const menuLeft = anchor ? Math.min(anchor.x, screenWidth - menuWidth - 8) : 0;
  const contentHeight =
    options.length * OPTION_HEIGHT +
    8 +
    DIVIDER_HEIGHT * options.filter((o) => o.dividerBefore).length;
  const roomBelow = anchor ? screenHeight - (anchor.y + anchor.height) - 28 : 0;
  const roomAbove = anchor ? anchor.y - 56 : 0;
  const opensUp = roomBelow < Math.min(contentHeight, 220) && roomAbove > roomBelow;
  const menuMaxHeight = Math.min(320, opensUp ? roomAbove : roomBelow);
  const menuHeight = Math.min(contentHeight, menuMaxHeight);
  const menuTop = anchor ? (opensUp ? anchor.y - menuHeight - 4 : anchor.y + anchor.height + 4) : 0;
  // Open scrolled to the current choice, a row shown above it where possible.
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  );
  const initialOffset = Math.max(
    0,
    Math.min(selectedIndex * OPTION_HEIGHT - OPTION_HEIGHT, contentHeight - menuHeight)
  );

  return (
    <Modal visible={anchor != null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      {anchor ? (
        <View
          style={[
            styles.menu,
            { top: menuTop, left: menuLeft, width: menuWidth, maxHeight: menuMaxHeight },
          ]}>
          <ScrollView
            ref={menuScrollRef}
            contentContainerStyle={styles.menuContent}
            // A ScrollView in a newly opened Modal ignores contentOffset on
            // iOS, so the menu scrolls to the current choice once laid out.
            onLayout={() => menuScrollRef.current?.scrollTo({ y: initialOffset, animated: false })}
            bounces={false}>
            {options.map((option) => {
              const isSelected = option.value === value;
              return (
                <View key={String(option.value)} style={option.dividerBefore && styles.divided}>
                  <Pressable
                    onPress={() => onChoose(option.value)}
                    accessibilityRole="menuitem"
                    accessibilityState={{ selected: isSelected }}
                    style={({ pressed }) => [
                      styles.option,
                      (isSelected || pressed) && styles.optionSelected,
                    ]}>
                    {option.color ? (
                      <View style={[styles.optionDot, { backgroundColor: option.color }]} />
                    ) : null}
                    <Text style={styles.optionText}>{option.label}</Text>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </Modal>
  );
}

/** The header's search field, always shown in the phone's stacked header. */
export function SearchField({
  value,
  onChangeText,
  label,
}: {
  value: string;
  onChangeText: (text: string) => void;
  /** What it searches, for screen readers; every search field shows just "Search...". */
  label: string;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  const placeholderColor = palette.name === 'light' ? 'rgba(71, 85, 105, 0.78)' : palette.textMuted;
  return (
    <View style={styles.searchBox}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder="Search..."
        placeholderTextColor={placeholderColor}
        selectionColor={palette.accent}
        keyboardAppearance={palette.name}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        clearButtonMode="while-editing"
        accessibilityLabel={label}
        style={styles.search}
      />
      {/* Over the field, so a tap on it is a tap on the field. */}
      <View style={styles.searchIcon} pointerEvents="none">
        <Icon ios="magnifyingglass" android="search" size={16} color={placeholderColor} />
      </View>
    </View>
  );
}

/** A bare icon in the header: Home's shop, mailbox and notifications. */
export function HeaderIconButton({
  ios,
  android,
  label,
  onPress,
  badge = 0,
}: {
  ios: 'storefront' | 'envelope' | 'bell';
  android: 'storefront' | 'mail' | 'notifications';
  label: string;
  onPress: () => void;
  /** How many are unread: a count on the icon's corner, "9+" past nine, as on the web. */
  badge?: number;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      // The count is in the label too; the badge is only what the eye sees.
      accessibilityLabel={badge > 0 ? `${label}, ${badge} unread` : label}
      style={styles.iconButton}>
      {({ pressed }) => (
        <>
          <Icon
            ios={ios}
            android={android}
            size={22}
            color={pressed ? palette.accentText : palette.text}
          />
          {badge > 0 ? (
            <View style={styles.badge} pointerEvents="none">
              <Text style={styles.badgeText}>
                {badge > INBOX_BADGE_MAX ? `${INBOX_BADGE_MAX}+` : badge}
              </Text>
            </View>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

/** The square grey "+" beside the search field (its label is hidden on phones). */
export function HeaderAddButton({
  label,
  onPress,
  showLabel = false,
}: {
  label: string;
  onPress: () => void;
  /** "+ Holiday": the web writes the label when the header has no search. */
  showLabel?: boolean;
}) {
  const palette = useTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Add ${label}`}
      style={({ pressed }) => [
        styles.add,
        showLabel && styles.addLabelled,
        pressed && styles.addPressed,
      ]}>
      {/* As the rows' swipe-left Edit button: frosted glass, edged and tinted grey. */}
      <BlurView style={StyleSheet.absoluteFill} intensity={30} tint={palette.blurTint} />
      <View style={[StyleSheet.absoluteFill, styles.addTint]} />
      <Icon ios="plus" android="add" size={18} color={ADD_COLOR} />
      {showLabel ? <Text style={styles.addLabel}>{label}</Text> : null}
    </Pressable>
  );
}

/** The rows' Edit grey (Daily Logs' swipe actions). */
const ADD_COLOR = '#a1a1aa';

const makeStyles = (colors: Palette) => {
  const light = colors.name === 'light';
  // ksetaria-web's --surface-select / -hover and --slate-border-45, by theme.
  const SELECT_SURFACE = light ? '#ffffff' : '#2b2f34';
  const SELECT_SURFACE_SELECTED = light ? '#eef2ff' : '#393f47';
  const SELECT_BORDER = light ? 'rgba(100, 116, 139, 0.4)' : 'rgba(148, 163, 184, 0.45)';
  return StyleSheet.create({
    trigger: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      minHeight: 34,
      paddingHorizontal: 9,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: SELECT_BORDER,
      backgroundColor: SELECT_SURFACE,
    },
    triggerCard: {
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderColor: light ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.16)',
      backgroundColor: light ? '#ffffff' : 'rgba(15, 23, 42, 0.32)',
    },
    triggerPressed: { backgroundColor: SELECT_SURFACE_SELECTED },
    triggerTextCard: { fontSize: 15 },
    placeholder: { color: light ? 'rgba(100, 116, 139, 0.7)' : 'rgba(226, 232, 240, 0.45)' },
    triggerText: { flex: 1, fontFamily: fonts.regular, fontSize: 13, color: colors.text },
    menu: {
      position: 'absolute',
      borderRadius: 10,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.2)',
      backgroundColor: SELECT_SURFACE,
      boxShadow: light ? '0 10px 18px rgba(15, 23, 42, 0.1)' : '0 7px 14px rgba(0, 0, 0, 0.58)',
      overflow: 'hidden',
    },
    menuContent: { padding: 4 },
    divided: {
      borderTopWidth: 1,
      borderTopColor: light ? 'rgba(15, 23, 42, 0.1)' : 'rgba(255, 255, 255, 0.14)',
      marginTop: 4,
      paddingTop: 4,
    },
    option: {
      height: OPTION_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderRadius: 8,
      paddingHorizontal: 12,
    },
    optionDot: { width: 9, height: 9, borderRadius: 5 },
    optionSelected: { backgroundColor: SELECT_SURFACE_SELECTED },
    optionText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 18, color: colors.text },
    searchBox: { flex: 1, minWidth: 0 },
    searchIcon: { position: 'absolute', left: 10, top: 0, bottom: 0, justifyContent: 'center' },
    search: {
      minHeight: 39,
      paddingLeft: 33,
      paddingRight: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: SELECT_BORDER,
      backgroundColor: light ? '#ffffff' : 'rgba(15, 23, 42, 0.42)',
      color: colors.text,
      fontFamily: fonts.regular,
      fontSize: 16,
    },
    add: {
      width: 39,
      height: 39,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: ADD_COLOR,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    addTint: { backgroundColor: `${ADD_COLOR}22` },
    addPressed: { opacity: 0.7 },
    addLabelled: { width: 'auto', flexDirection: 'row', gap: 6, paddingHorizontal: 14 },
    addLabel: { fontFamily: fonts.semibold, fontSize: 14, color: ADD_COLOR },
    iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    badge: {
      position: 'absolute',
      top: 2,
      right: 1,
      minWidth: 17,
      height: 17,
      paddingHorizontal: 4,
      borderRadius: 9,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
      // Lifts it off the icon underneath.
      boxShadow: `0 0 0 2px ${light ? 'rgba(248, 250, 252, 0.95)' : 'rgba(24, 24, 27, 0.9)'}`,
    },
    badgeText: { fontFamily: fonts.bold, fontSize: 10.5, lineHeight: 13, color: '#ffffff' },
  });
};
