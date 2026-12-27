import { BlurView } from 'expo-blur';
import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, StyleSheet, View } from 'react-native';
import Animated, { css, useReducedMotion } from 'react-native-reanimated';

import { Pressable } from '@/components/Pressable';
import { Icon, Text } from '@/components/ui';
import { fonts, type Palette } from '@/theme';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * ksetaria-web's InAppMessagePopup at phone width (in-app-message-popup.css
 * max-width 720px): a small glowing card that types its message out a
 * character at a time and waits. Its button reads Next while there is more to
 * come, pressable once the line on screen has finished, and Close at the end.
 * Messages never move on by themselves.
 *
 * TypewriterMessagePopup is the plain one (the Ksetral Rift and Shop
 * notifications); the Administrator's welcome builds on MessagePopupModal,
 * MessageCard, useTypedText and the buttons below.
 */

const START_DELAY_MS = 350;
const CHAR_DELAY_MS = 45;
const FULL = Number.MAX_SAFE_INTEGER;

export const MESSAGE_NEXT_LABEL = 'Next';
export const MESSAGE_CLOSE_LABEL = 'Close';

export type MessageIcon = {
  ios: Parameters<typeof Icon>[0]['ios'];
  android: Parameters<typeof Icon>[0]['android'];
};
const INFO: MessageIcon = { ios: 'info.circle', android: 'info' };

const glowPulse = css.keyframes({
  '0%': {
    borderColor: 'rgba(56, 189, 248, 0.7)',
    boxShadow:
      '0 0 0 1px rgba(56, 189, 248, 0.26), 0 0 14px rgba(56, 189, 248, 0.4), 0 0 32px rgba(14, 165, 233, 0.22)',
  },
  '50%': {
    borderColor: 'rgba(125, 211, 252, 0.95)',
    boxShadow:
      '0 0 0 1px rgba(125, 211, 252, 0.42), 0 0 24px rgba(56, 189, 248, 0.65), 0 0 52px rgba(14, 165, 233, 0.42)',
  },
  '100%': {
    borderColor: 'rgba(56, 189, 248, 0.7)',
    boxShadow:
      '0 0 0 1px rgba(56, 189, 248, 0.26), 0 0 14px rgba(56, 189, 248, 0.4), 0 0 32px rgba(14, 165, 233, 0.22)',
  },
});

const blink = css.keyframes({
  '0%': { opacity: 1 },
  '49%': { opacity: 1 },
  '50%': { opacity: 0 },
  '100%': { opacity: 0 },
});

const fadeIn = css.keyframes({
  from: { opacity: 0, transform: [{ translateY: 6 }, { scale: 0.98 }] },
  to: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
});

/**
 * Types `text` out from the start whenever `key` changes: a short pause, then
 * a character at a time. With reduced motion it is all there at once.
 */
export function useTypedText(text: string, key: string) {
  const reduceMotion = useReducedMotion();
  const [typing, setTyping] = useState({ key, count: reduceMotion ? FULL : 0 });
  let count = typing.count;
  if (typing.key !== key) {
    count = reduceMotion ? FULL : 0;
    setTyping({ key, count });
  }
  const done = count >= text.length;

  useEffect(() => {
    if (done) return;
    const timer = setTimeout(
      () =>
        setTyping((current) => (current.key === key ? { key, count: current.count + 1 } : current)),
      count === 0 ? START_DELAY_MS : CHAR_DELAY_MS
    );
    return () => clearTimeout(timer);
  }, [key, count, done]);

  return { shown: text.slice(0, count), done };
}

/**
 * The dimmed screen the card sits on. Its children mount each time it opens,
 * so a message types from the start again.
 */
export function MessagePopupModal({
  visible,
  onDismiss,
  children,
}: {
  visible: boolean;
  /** Tapping outside or Android's back closes it; leave out to keep it open. */
  onDismiss?: () => void;
  children: ReactNode;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => onDismiss?.()}>
      <KeyboardAvoidingView behavior="padding" style={styles.scrim}>
        {onDismiss ? (
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onDismiss}
            accessibilityLabel={MESSAGE_CLOSE_LABEL}
          />
        ) : null}
        {children}
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** The glowing card: its title between two icons, the message, and a footer. */
export function MessageCard({
  title,
  icon = INFO,
  size = 'regular',
  footer,
  children,
}: {
  title: string;
  icon?: MessageIcon;
  /** 'tall' for a longer message, 'complete' for the longest (the web's --complete card). */
  size?: 'regular' | 'tall' | 'complete';
  footer: ReactNode;
  children: ReactNode;
}) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReducedMotion();
  const titleIcon = (
    <Icon ios={icon.ios} android={icon.android} size={18} color={light ? '#2563eb' : '#93c5fd'} />
  );

  return (
    <Animated.View
      style={[styles.shell, !reduceMotion && { animationName: fadeIn, animationDuration: '700ms' }]}
      pointerEvents="box-none">
      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.card,
          size === 'tall' && styles.cardTall,
          size === 'complete' && styles.cardComplete,
          !reduceMotion && {
            animationName: glowPulse,
            animationDuration: '2.4s',
            animationDelay: '0.7s',
            animationIterationCount: 'infinite',
            animationTimingFunction: 'ease-in-out',
          },
        ]}>
        <BlurView style={StyleSheet.absoluteFill} intensity={30} tint={palette.blurTint} />
        <View style={[StyleSheet.absoluteFill, styles.glass]} />

        <View style={styles.header}>
          <View style={styles.titleIcon} shouldRasterizeIOS>
            {titleIcon}
          </View>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <View style={styles.titleIcon} shouldRasterizeIOS>
            {titleIcon}
          </View>
        </View>

        <View style={styles.body} accessibilityLiveRegion="polite">
          {children}
        </View>

        <View style={styles.footer}>{footer}</View>
      </Animated.View>
    </Animated.View>
  );
}

/** The message so far, with a blinking cursor while it is still typing. */
export function MessageParagraph({
  text,
  shown,
  done,
}: {
  text: string;
  shown: string;
  done: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Text style={styles.paragraph} accessibilityLabel={text}>
      {shown}
      {!done ? (
        <Text style={styles.cursorSlot}>
          {' '}
          <Animated.View
            style={[
              styles.cursor,
              {
                animationName: blink,
                animationDuration: '0.9s',
                animationIterationCount: 'infinite',
              },
            ]}
          />
        </Text>
      ) : null}
    </Text>
  );
}

/** The outlined Next / Close button. */
export function MessageButton({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.skip,
        pressed && styles.skipPressed,
        disabled && styles.skipDisabled,
      ]}>
      <Text style={styles.skipText}>{label}</Text>
    </Pressable>
  );
}

/** The solid blue button: Reply, Begin the Journey. */
export function MessagePrimaryButton({
  label,
  onPress,
  disabled = false,
  wide = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** Across the whole footer, as Begin the Journey is. */
  wide?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.primary,
        wide && styles.primaryWide,
        pressed && styles.primaryPressed,
        disabled && styles.primaryDisabled,
      ]}>
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

export function TypewriterMessagePopup({
  visible,
  onClose,
  title,
  paragraphs,
  icon = INFO,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  paragraphs: readonly string[];
  icon?: MessageIcon;
}) {
  return (
    <MessagePopupModal visible={visible} onDismiss={onClose}>
      <TypewriterCard onClose={onClose} title={title} paragraphs={paragraphs} icon={icon} />
    </MessagePopupModal>
  );
}

function TypewriterCard({
  onClose,
  title,
  paragraphs,
  icon,
}: {
  onClose: () => void;
  title: string;
  paragraphs: readonly string[];
  icon: MessageIcon;
}) {
  const [index, setIndex] = useState(0);
  const text = paragraphs[index] ?? '';
  const { shown, done } = useTypedText(text, String(index));
  const last = index >= paragraphs.length - 1;

  return (
    <MessageCard
      title={title}
      icon={icon}
      footer={
        <MessageButton
          label={last ? MESSAGE_CLOSE_LABEL : MESSAGE_NEXT_LABEL}
          onPress={() => (last ? onClose() : setIndex((current) => current + 1))}
          disabled={!last && !done}
        />
      }>
      <MessageParagraph key={index} text={text} shown={shown} done={done} />
    </MessageCard>
  );
}

const GLOW_TEXT = {
  textShadowColor: 'rgba(56, 189, 248, 0.85)',
  textShadowOffset: { width: 0, height: 0 },
  textShadowRadius: 8,
} as const;

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    scrim: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 16,
      backgroundColor: light ? 'rgba(15, 23, 42, 0.216)' : 'rgba(3, 7, 18, 0.72)',
    },
    // min(100%, 19.5rem) by min(48dvh, 12.25rem)
    shell: { width: '100%', maxWidth: 312 },
    card: {
      height: 196,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: 'rgba(56, 189, 248, 0.75)',
      overflow: 'hidden',
      boxShadow:
        '0 0 0 1px rgba(56, 189, 248, 0.32), 0 0 18px rgba(56, 189, 248, 0.5), 0 0 42px rgba(14, 165, 233, 0.32)',
    },
    cardTall: { height: 268 },
    cardComplete: { height: 320 },
    glass: { backgroundColor: 'rgba(125, 211, 252, 0.08)' },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7.2,
      paddingVertical: 12,
      paddingHorizontal: 16,
      borderBottomWidth: 1,
      borderBottomColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
      backgroundColor: 'rgba(147, 197, 253, 0.04)',
    },
    // Its glow is drawn once and kept (shouldRasterizeIOS), not worked out every frame.
    titleIcon: {
      shadowColor: light ? '#0284c7' : '#38bdf8',
      shadowOpacity: 0.8,
      shadowRadius: 5,
      shadowOffset: { width: 0, height: 0 },
    },
    title: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      letterSpacing: 1.7,
      color: light ? '#1e293b' : '#ffffff',
      ...GLOW_TEXT,
    },
    body: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 13.6,
      paddingHorizontal: 16,
    },
    // Stretched across the card, so it wraps at the card's width rather than
    // its own, with the spacing on the paragraph itself so lines are measured with it.
    paragraph: {
      alignSelf: 'stretch',
      textAlign: 'center',
      fontFamily: fonts.regular,
      fontSize: 12.5,
      lineHeight: 17,
      letterSpacing: 1.5,
      color: light ? '#1e293b' : '#ffffff',
      ...GLOW_TEXT,
    },
    cursorSlot: { fontSize: 12.5 },
    cursor: {
      width: 5,
      height: 12.5,
      backgroundColor: '#bae6fd',
      boxShadow: '0 0 12px rgba(56, 189, 248, 0.9)',
    },
    footer: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10.4,
      paddingHorizontal: 16,
      paddingBottom: 16,
    },
    skip: {
      minHeight: 40,
      paddingHorizontal: 16,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: 'rgba(125, 211, 252, 0.35)',
      backgroundColor: 'rgba(14, 165, 233, 0.12)',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: '0 0 10px rgba(56, 189, 248, 0.22)',
    },
    skipPressed: {
      backgroundColor: 'rgba(14, 165, 233, 0.2)',
      borderColor: 'rgba(125, 211, 252, 0.55)',
    },
    skipDisabled: { opacity: 0.4 },
    skipText: {
      fontFamily: fonts.semibold,
      fontSize: 11.5,
      letterSpacing: 0.9,
      textTransform: 'uppercase',
      color: '#bae6fd',
    },
    primary: {
      minHeight: 40,
      paddingHorizontal: 16,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: 'rgba(125, 211, 252, 0.65)',
      backgroundColor: '#0284c7',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: '0 0 8px rgba(56, 189, 248, 0.55), 0 0 18px rgba(14, 165, 233, 0.4)',
    },
    primaryWide: { flex: 1 },
    primaryPressed: { backgroundColor: '#0ea5e9' },
    primaryDisabled: { opacity: 0.55 },
    primaryText: { fontFamily: fonts.semibold, fontSize: 14.5, color: '#ffffff' },
  });
};
