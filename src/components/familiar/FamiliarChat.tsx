import { useQueryClient } from '@tanstack/react-query';
import { BlurView } from 'expo-blur';
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  css,
  cubicBezier,
  interpolate,
  Extrapolation,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  runOnJS,
  withRepeat,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { Pressable } from '@/components/Pressable';
import { useSignedInUser } from '@/auth/AuthProvider';
import { useVoiceWake } from './FamiliarVoiceWake';
import { Icon, Text } from '@/components/ui';
import {
  activeFamiliarKey,
  FAMILIAR_INPUT_PLACEHOLDER,
  FAMILIAR_LOW_BALANCE_LABEL,
  FAMILIAR_SEND_LABEL,
  type ActiveFamiliar,
} from '@/lib/familiar';
import { pickChatGreeting, pickTapLine } from '@/lib/familiars/dialogs';
import { QURINOA_PRESENTATION } from '@/lib/familiars/qurinoa';
import { fonts, type Palette } from '@/theme';

import { familiarNickname, useClickReaction, useSpeakingFace } from './FamiliarAtHome';
import { useFamiliarChat, type FamiliarMessage, type SpotRect } from './FamiliarChatProvider';
import { FamiliarConsent } from './FamiliarConsent';
import { FamiliarStage } from './FamiliarStage';
import { useTheme, useThemedStyles } from '@/lib/themeContext';

/*
 * The familiar chat as a phone chat screen: the app behind blurs, the
 * familiar comes forward large at the top (no title bar, just an X at the
 * top right to close), thinking while a reply is on its way and talking as the reply
 * comes in, the conversation beneath her, and a message field that rides on
 * the keyboard. Older messages scroll up behind her and fade away as they go,
 * rather than being cut off at her feet. When the keyboard is up she steps
 * back to make room for the conversation. Tapping her makes her flinch, as on
 * Home.
 *
 * The web's launcher panel (the same conversation, at phone width) becomes
 * this screen; the API, the conversation and its limits are the same.
 */

const PRESENTATION = QURINOA_PRESENTATION;
/** The message field while what is said goes to her. */
const FAMILIAR_LISTENING_PLACEHOLDER = 'Listening...';

/** The familiar's stage; she keeps her size whether or not the keyboard is up. */
const STAGE_HEIGHT = 360;
/** How far below the top of the chat her stage starts, clear of the header buttons. */
const STAGE_TOP = 80;
/** How far above her feet a message is gone, and below them it is whole. */
const FADE_ABOVE = 110;
const FADE_BELOW = 30;
/** Closing: the chat fading out, and, off Home, her slipping away before it. */
const CHROME_FADE_MS = 260;
const AWAY_MS = 380;
/**
 * Landing back on Home: her copy here stays over Home's own while that one,
 * paused while the chat was open, shows again and draws fresh frames; then
 * this one fades out over it. No stale or empty frame between the two.
 */
const HANDOFF_WAKE_MS = 60;
const HANDOFF_FADE_MS = 140;

// She steps forward out of the blur as the chat opens.
const comeForward = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: 70 }, { scale: 0.55 }] },
  '100%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
});
const COME_FORWARD_EASING = cubicBezier(0.2, 0.9, 0.25, 1.15);

const bounce = css.keyframes({
  '0%': { opacity: 0.4, transform: [{ translateY: 0 }] },
  '30%': { opacity: 1, transform: [{ translateY: -4 }] },
  '60%': { opacity: 0.4, transform: [{ translateY: 0 }] },
  '100%': { opacity: 0.4, transform: [{ translateY: 0 }] },
});

export function FamiliarChat({
  visible,
  from,
  greeting,
  onClose,
}: {
  visible: boolean;
  /** Where she stood on Home, to come forward from; otherwise she steps up out of the blur. */
  from: SpotRect | null;
  /** Her line as it opens, in place of her usual greeting (called by name, she answers). */
  greeting?: string | null;
  onClose: () => void;
}) {
  // The back button asks the screen to close, so she can go home first.
  const requestCloseRef = useRef<(() => void) | null>(null);
  return (
    <Modal
      visible={visible}
      transparent
      // The screen fades itself in and out, around her flight.
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => (requestCloseRef.current ? requestCloseRef.current() : onClose())}>
      <ChatScreen
        from={from}
        greeting={greeting ?? null}
        onClose={onClose}
        requestCloseRef={requestCloseRef}
      />
    </Modal>
  );
}

function ChatScreen({
  from,
  greeting,
  onClose,
  requestCloseRef,
}: {
  from: SpotRect | null;
  greeting: string | null;
  onClose: () => void;
  requestCloseRef: RefObject<(() => void) | null>;
}) {
  const palette = useTheme();
  const light = palette.name === 'light';
  const styles = useThemedStyles(makeStyles);
  const chat = useFamiliarChat();
  const {
    messages,
    draft,
    setDraft,
    isSending,
    isLowBalance,
    energy,
    send,
    setChatOpen,
    setChatClosing,
    measureHomeSpot,
  } = chat;
  const reduceMotion = useReducedMotion();
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const stageHeight = STAGE_HEIGHT;
  // Where the list has scrolled to, and where her feet are, for the fade.
  const scrollY = useSharedValue(0);
  const feet = useSharedValue(STAGE_TOP + STAGE_HEIGHT);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.value = event.contentOffset.y;
  });

  // Coming forward from her spot on Home: once her place here is measured,
  // she starts over where she stood there and springs to it.
  const frameRef = useRef<ComponentRef<typeof View>>(null);
  const flight = useSharedValue({ dx: 0, dy: 0, scale: 1 });
  const progress = useSharedValue(from && !reduceMotion ? 0 : 1);
  const [placed, setPlaced] = useState(!from || reduceMotion);
  const onFrameLayout = () => {
    if (placed || !from) return;
    frameRef.current?.measureInWindow((x, y, width, height) => {
      if (!width || !height) return setPlaced(true);
      // Home draws her whole frame inside its cell, as large as it fits.
      const fit = Math.min(from.width / width, from.height / height);
      flight.value = {
        dx: from.x + from.width / 2 - (x + width / 2),
        dy: from.y + from.height / 2 - (y + height / 2),
        scale: fit,
      };
      setPlaced(true);
      progress.value = withSpring(1, { damping: 17, stiffness: 120, mass: 0.9 });
    });
  };
  // Everything but her: the blur, the conversation and the field.
  const shown = useSharedValue(0);
  useEffect(() => {
    shown.set(withTiming(1, { duration: reduceMotion ? 0 : 240 }));
  }, [shown, reduceMotion]);
  const withChrome = useAnimatedStyle(() => ({ opacity: shown.value }));

  // Closing on Home: the chat fades while she flies back to her spot there,
  // and only once she is there does Home take her back. On any other page
  // she has no spot to go to, so she slips away off the side of the screen
  // first, and the chat closes after her.
  const { width: screenWidth } = useWindowDimensions();
  const [closing, setClosing] = useState(false);
  // Home shows and wakes its familiar under this one, then this one fades.
  const handoff = useSharedValue(1);
  const handBackHome = () => {
    setChatOpen(false);
    handoff.set(
      withDelay(
        HANDOFF_WAKE_MS,
        withTiming(0, { duration: HANDOFF_FADE_MS }, (done) => {
          if (done) runOnJS(onClose)();
        })
      )
    );
  };
  const finish = () => {
    setChatOpen(false);
    onClose();
  };
  const fadeOutAndFinish = () => {
    shown.set(withTiming(0, { duration: reduceMotion ? 0 : CHROME_FADE_MS }));
    setTimeout(finish, reduceMotion ? 0 : CHROME_FADE_MS);
  };
  const close = async () => {
    if (closing) return;
    setClosing(true);
    Keyboard.dismiss();
    if (reduceMotion) return fadeOutAndFinish();
    const home = await measureHomeSpot();
    // Measured as she stands now, at full size and in place.
    const frame = await new Promise<SpotRect | null>((resolve) => {
      if (!frameRef.current) return resolve(null);
      frameRef.current.measureInWindow((x, y, width, height) =>
        resolve(width ? { x, y, width, height } : null)
      );
    });
    if (!frame) return fadeOutAndFinish();
    progress.value = 1;
    if (!home) {
      // Past the right edge of the screen.
      flight.value = { dx: screenWidth - frame.x + 24, dy: 0, scale: 1 };
      progress.value = withTiming(
        0,
        { duration: AWAY_MS, easing: Easing.in(Easing.cubic) },
        (done) => {
          if (done) runOnJS(fadeOutAndFinish)();
        }
      );
      return;
    }
    // Home's copy wakes (still hidden) for the flight, so it's current on landing.
    setChatClosing(true);
    shown.set(withTiming(0, { duration: CHROME_FADE_MS }));
    flight.value = {
      dx: home.x + home.width / 2 - (frame.x + frame.width / 2),
      dy: home.y + home.height / 2 - (frame.y + frame.height / 2),
      scale: Math.min(home.width / frame.width, home.height / frame.height),
    };
    progress.value = withTiming(0, { duration: 420 }, (done) => {
      if (done) runOnJS(handBackHome)();
    });
  };
  useEffect(() => {
    requestCloseRef.current = () => void close();
    return () => {
      requestCloseRef.current = null;
    };
  });

  const comeForwardFromHome = useAnimatedStyle(() => {
    const left = 1 - progress.value;
    return {
      opacity: handoff.value,
      transform: [
        { translateX: flight.value.dx * left },
        { translateY: flight.value.dy * left },
        { scale: flight.value.scale + (1 - flight.value.scale) * progress.value },
      ],
    };
  });

  // While this is open her replies stay here, not in the Home bubble.
  useEffect(() => {
    setChatOpen(true);
    return () => setChatOpen(false);
  }, [setChatOpen]);

  // Each time the chat opens she asks how she can help, by name.
  const { user, profile } = useSignedInUser();
  const queryClient = useQueryClient();
  const { greet } = chat;
  useEffect(() => {
    const familiar = queryClient.getQueryData<ActiveFamiliar | null>([
      'familiar',
      user.userId,
      'active',
    ]);
    const line = greeting ?? pickChatGreeting(familiar?.dialogs, familiarNickname(profile));
    if (line) greet(line);
    // Once per opening: this screen is mounted fresh each time the chat opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Flying home she is drawn by the flight from wherever she was going.
  const flying = from != null || closing;

  // Thinking while a reply is on its way, talking while she says it.
  const speakingFace = useSpeakingFace(chat.utterance);
  const voiceWake = useVoiceWake();
  const { reaction, reactionKey, onPress } = useClickReaction(() => {
    const familiar = queryClient.getQueryData<ActiveFamiliar | null>(
      activeFamiliarKey(user.userId)
    );
    const cry = pickTapLine(familiar?.dialogs);
    if (cry) chat.exclaim(cry.text, cry.expression);
  });
  const resting = isSending
    ? PRESENTATION.expressions.busy
    : (speakingFace ?? PRESENTATION.expressions.idle);

  const canSend = !isSending && chat.hasConsent && draft.trim().length > 0;

  return (
    <View style={styles.screen}>
      {/* The app behind, blurred. */}
      <Animated.View style={[StyleSheet.absoluteFill, withChrome]} pointerEvents="none">
        <BlurView style={StyleSheet.absoluteFill} intensity={50} tint={palette.blurTint} />
        <View style={[StyleSheet.absoluteFill, styles.dim]} />
      </Animated.View>
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {/* How much of this month's allowance is left, top left, like an energy bar. */}
          {energy !== null ? (
            <Animated.View style={[styles.energy, withChrome]} pointerEvents="none">
              <EnergyBar energy={energy} low={isLowBalance || energy === 0} />
            </Animated.View>
          ) : null}
          {/* The voice switch and X to close, floating over the top right of her stage. */}
          <Animated.View style={[styles.header, withChrome]} pointerEvents="box-none">
            <Pressable
              onPress={() => chat.setVoiceOn(!chat.isVoiceOn)}
              hitSlop={8}
              accessibilityRole="switch"
              accessibilityLabel="Familiar voice"
              accessibilityState={{ checked: chat.isVoiceOn }}
              style={({ pressed }) => [styles.headerButton, pressed && styles.headerButtonPressed]}>
              <Icon
                ios={chat.isVoiceOn ? 'speaker.wave.2.fill' : 'speaker.slash.fill'}
                android={chat.isVoiceOn ? 'volume_up' : 'volume_off'}
                // The speaker glyph draws smaller than the X at one size: this matches them.
                size={25}
                color={light ? '#334155' : '#e2e8f0'}
              />
            </Pressable>
            <Pressable
              onPress={() => void close()}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close chat"
              style={({ pressed }) => [styles.headerButton, pressed && styles.headerButtonPressed]}>
              <Icon ios="xmark" android="close" size={20} color={light ? '#334155' : '#e2e8f0'} />
            </Pressable>
          </Animated.View>

          <View style={styles.flex}>
            {/* The conversation, running up behind her. */}
            <Animated.ScrollView
              ref={scrollRef}
              style={[StyleSheet.absoluteFill, withChrome]}
              contentContainerStyle={[styles.messages, { paddingTop: STAGE_TOP + stageHeight }]}
              onScroll={onScroll}
              scrollEventThrottle={16}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}>
              {messages.map((message) => (
                <MessageBubble key={message.id} message={message} scrollY={scrollY} feet={feet} />
              ))}
              {isSending ? <TypingBubble reduceMotion={reduceMotion} /> : null}
            </Animated.ScrollView>

            {/* Her stage, over the top of the conversation. */}
            <Animated.View
              pointerEvents="box-none"
              style={[styles.stage, { top: STAGE_TOP, height: stageHeight }]}>
              <Animated.View
                ref={frameRef}
                collapsable={false}
                onLayout={onFrameLayout}
                style={[
                  styles.stageFrame,
                  flying
                    ? [comeForwardFromHome, !placed && styles.hidden]
                    : !reduceMotion && {
                        animationName: comeForward,
                        animationDuration: '560ms',
                        animationTimingFunction: COME_FORWARD_EASING,
                        animationFillMode: 'both',
                      },
                ]}>
                <FamiliarStage
                  expression={reaction ?? resting}
                  expressionKey={reactionKey}
                  onCharacterPress={onPress}
                />
              </Animated.View>
            </Animated.View>
          </View>

          {/* The field, on the keyboard; until the user lets her use OpenAI, that question. */}
          <Animated.View style={withChrome}>
            {chat.needsConsent ? (
              <FamiliarConsent onDecline={() => void close()} />
            ) : (
              <>
                {isLowBalance ? (
                  <Text style={styles.notice}>{FAMILIAR_LOW_BALANCE_LABEL}</Text>
                ) : null}
                <View style={styles.composer}>
                  <View style={styles.field}>
                    <TextInput
                      value={draft}
                      onChangeText={setDraft}
                      placeholder={
                        voiceWake?.isHearing
                          ? FAMILIAR_LISTENING_PLACEHOLDER
                          : FAMILIAR_INPUT_PLACEHOLDER
                      }
                      placeholderTextColor={
                        light
                          ? 'rgba(71, 85, 105, 0.7)'
                          : light
                            ? 'rgba(71, 85, 105, 0.7)'
                            : 'rgba(148, 163, 184, 0.7)'
                      }
                      multiline
                      editable={!isSending}
                      style={styles.input}
                      accessibilityLabel={FAMILIAR_INPUT_PLACEHOLDER}
                    />
                  </View>
                  {voiceWake?.isAvailable ? (
                    <Pressable
                      onPress={voiceWake.listenNow}
                      disabled={isSending}
                      accessibilityRole="button"
                      accessibilityLabel={voiceWake.isHearing ? 'Stop listening' : 'Speak to her'}
                      accessibilityState={{ disabled: isSending, selected: voiceWake.isHearing }}
                      style={({ pressed }) => [
                        styles.mic,
                        voiceWake.isHearing && styles.micHearing,
                        pressed && styles.micPressed,
                        isSending && styles.micDisabled,
                      ]}>
                      <Icon
                        ios={voiceWake.isHearing ? 'waveform' : 'mic.fill'}
                        android="mic"
                        size={18}
                        color={voiceWake.isHearing ? '#ffffff' : light ? '#475569' : '#cbd5e1'}
                      />
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={send}
                    disabled={!canSend}
                    accessibilityRole="button"
                    accessibilityLabel={FAMILIAR_SEND_LABEL}
                    accessibilityState={{ disabled: !canSend }}
                    style={({ pressed }) => [
                      styles.send,
                      !canSend && styles.sendDisabled,
                      pressed && canSend && styles.sendPressed,
                    ]}>
                    <Icon ios="paperplane.fill" android="send" size={17} color="#ffffff" />
                  </Pressable>
                </View>
              </>
            )}
          </Animated.View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

function MessageBubble({
  message,
  scrollY,
  feet,
}: {
  message: FamiliarMessage;
  scrollY: SharedValue<number>;
  feet: SharedValue<number>;
}) {
  const styles = useThemedStyles(makeStyles);
  const mine = message.role === 'user';
  // Where it sits in the list; with the scroll, where it is on screen.
  const top = useSharedValue(0);
  const height = useSharedValue(0);
  // Fading as it rises past her feet, gone by the time it is behind her.
  const fade = useAnimatedStyle(() => {
    const middle = top.value + height.value / 2 - scrollY.value;
    return {
      opacity: interpolate(
        middle,
        [feet.value - FADE_ABOVE, feet.value + FADE_BELOW],
        [0, 1],
        Extrapolation.CLAMP
      ),
    };
  });
  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      onLayout={(event) => {
        top.value = event.nativeEvent.layout.y;
        height.value = event.nativeEvent.layout.height;
      }}
      style={[styles.row, mine ? styles.rowMine : styles.rowTheirs]}>
      {/* The fade on a view of its own, so it and the arrival don't fight over opacity. */}
      <Animated.View style={fade}>
        <View
          style={[
            styles.bubble,
            mine ? styles.bubbleMine : styles.bubbleTheirs,
            message.isError && styles.bubbleError,
          ]}>
          <Text
            selectable
            style={[
              styles.bubbleText,
              mine && styles.bubbleTextMine,
              message.isError && styles.bubbleTextError,
            ]}>
            {message.content}
          </Text>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

/** Three dots taking turns to rise, while she thinks. */
const ENERGY_TRACK_WIDTH = 72;
const ENERGY_FILL_WIDTH = ENERGY_TRACK_WIDTH - 5;
/** The mana's waves: one wavelength, and how far each layer is drawn so it can roll one. */
const WAVE_LENGTH = 22;
/** The vial's inside: 18 tall, less its rim (1) and padding (1.5) top and bottom. */
const WAVE_HEIGHT = 13;
const WAVE_SPAN = ENERGY_FILL_WIDTH + WAVE_LENGTH * 2;

/**
 * A layer of water seen side on: a sine-wave surface `level` of the way down
 * (0 top, 1 bottom), `amplitude` points high, filled to the bottom.
 */
function wavePath(level: number, amplitude: number) {
  const mid = WAVE_HEIGHT * level;
  let d = `M 0 ${WAVE_HEIGHT} L 0 ${mid.toFixed(2)}`;
  for (let x = 0; x <= WAVE_SPAN; x += 2) {
    const y = mid + amplitude * Math.sin((x / WAVE_LENGTH) * Math.PI * 2);
    d += ` L ${x} ${y.toFixed(2)}`;
  }
  return `${d} L ${WAVE_SPAN} ${WAVE_HEIGHT} Z`;
}

/** A mana bar of rolling liquid that drains as the month's familiar allowance is spent. */
function EnergyBar({ energy, low }: { energy: number; low: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const fill = useSharedValue(energy);
  useEffect(() => {
    fill.value = withTiming(energy, { duration: 600, easing: Easing.out(Easing.cubic) });
  }, [energy, fill]);
  // Inside the vial's rim (1) and padding (1.5) on each side.
  const fillStyle = useAnimatedStyle(() => ({ width: fill.value * ENERGY_FILL_WIDTH }));

  // The mana is liquid: two wave layers roll through it at different speeds,
  // each sliding one wavelength per loop so it lands back on itself.
  const reduceMotion = useReducedMotion();
  const near = useSharedValue(0);
  const far = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    const roll = (duration: number) =>
      withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1);
    near.value = roll(1600);
    far.value = roll(2600);
  }, [near, far, reduceMotion]);
  const nearStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -near.value * WAVE_LENGTH }],
  }));
  const farStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (far.value - 1) * WAVE_LENGTH }],
  }));
  const percent = Math.round(energy * 100);

  return (
    <View
      style={styles.energyRow}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Familiar energy"
      accessibilityValue={{ min: 0, max: 100, now: percent, text: `${percent}% left this month` }}>
      <View style={styles.energyTrack}>
        <Animated.View style={[styles.energyFill, low && styles.energyFillLow, fillStyle]}>
          <Animated.View style={[styles.wave, farStyle]}>
            <Svg width={WAVE_SPAN} height={WAVE_HEIGHT}>
              <Path d={wavePath(0.5, 2.4)} fill="rgba(191, 219, 254, 0.45)" />
            </Svg>
          </Animated.View>
          <Animated.View style={[styles.wave, nearStyle]}>
            <Svg width={WAVE_SPAN} height={WAVE_HEIGHT}>
              <Path d={wavePath(0.38, 2)} fill="rgba(255, 255, 255, 0.3)" />
            </Svg>
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  );
}

function TypingBubble({ reduceMotion }: { reduceMotion: boolean }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Animated.View entering={FadeIn.duration(200)} style={[styles.row, styles.rowTheirs]}>
      <View
        style={[styles.bubble, styles.bubbleTheirs, styles.typing]}
        accessibilityLabel="Thinking">
        {[0, 1, 2].map((index) => (
          <Animated.View
            key={index}
            style={[
              styles.dot,
              !reduceMotion && {
                animationName: bounce,
                animationDuration: '1.1s',
                animationDelay: `${index * 0.15}s`,
                animationIterationCount: 'infinite',
                animationTimingFunction: 'ease-in-out',
              },
            ]}
          />
        ))}
      </View>
    </Animated.View>
  );
}

const makeStyles = (palette: Palette) => {
  const light = palette.name === 'light';
  return StyleSheet.create({
    flex: { flex: 1 },
    screen: { flex: 1 },
    hidden: { opacity: 0 },
    // A dark veil over a pale blur reads as murky grey: the light theme frosts it instead.
    dim: { backgroundColor: light ? 'rgba(248, 250, 252, 0.55)' : 'rgba(4, 5, 10, 0.35)' },
    safe: { flex: 1 },

    header: { position: 'absolute', top: 4, right: 12, zIndex: 2, flexDirection: 'row', gap: 4 },
    energy: {
      position: 'absolute',
      top: 4,
      left: 20,
      zIndex: 2,
      height: 40,
      justifyContent: 'center',
    },
    energyRow: { flexDirection: 'row', alignItems: 'center' },
    // A mana bar: a dark vial with a fine rim, filled with blue fading to white.
    energyTrack: {
      width: ENERGY_TRACK_WIDTH,
      height: 18,
      borderRadius: 9,
      padding: 1.5,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: light ? 'rgba(37, 99, 235, 0.35)' : 'rgba(147, 197, 253, 0.4)',
      backgroundColor: light ? 'rgba(15, 23, 42, 0.08)' : 'rgba(10, 20, 45, 0.7)',
    },
    energyFill: {
      height: '100%',
      borderRadius: 6.5,
      experimental_backgroundImage:
        'linear-gradient(90deg, #1d4ed8 0%, #3b82f6 45%, #93c5fd 80%, #ffffff 100%)',
      boxShadow: '0 0 8px rgba(96, 165, 250, 0.75)',
      overflow: 'hidden',
    },
    wave: { position: 'absolute', top: 0, left: 0, width: WAVE_SPAN, height: WAVE_HEIGHT },
    energyFillLow: {
      experimental_backgroundImage: 'linear-gradient(90deg, #f59e0b 0%, #fcd34d 100%)',
    },
    headerButton: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
    },
    headerButtonPressed: {
      backgroundColor: light ? 'rgba(15, 23, 42, 0.068)' : 'rgba(255, 255, 255, 0.08)',
    },

    stage: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'visible',
    },
    // Her frame's shape, so she keeps it as the stage grows and shrinks.
    stageFrame: { height: '100%', aspectRatio: 1500 / 1860 },

    // Packed to the bottom, as in a messaging app: the newest sits on the
    // field and the rest rise above it.
    messages: {
      flexGrow: 1,
      justifyContent: 'flex-end',
      gap: 10,
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 12,
    },

    row: { maxWidth: '82%', gap: 3 },
    rowMine: { alignSelf: 'flex-end' },
    rowTheirs: { alignSelf: 'flex-start' },
    bubble: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 20 },
    bubbleMine: {
      borderBottomRightRadius: 6,
      experimental_backgroundImage: light
        ? 'linear-gradient(135deg, #64748b 0%, #475569 100%)'
        : 'linear-gradient(135deg, #4b5563 0%, #374151 100%)',
    },
    bubbleTheirs: {
      borderBottomLeftRadius: 6,
      borderWidth: 1,
      borderColor: light ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.08)',
      backgroundColor: light ? 'rgba(255, 255, 255, 0.88)' : 'rgba(255, 255, 255, 0.08)',
    },
    bubbleError: {
      borderColor: 'rgba(239, 68, 68, 0.4)',
      backgroundColor: 'rgba(239, 68, 68, 0.14)',
    },
    bubbleText: {
      fontFamily: fonts.regular,
      fontSize: 15.5,
      lineHeight: 21.5,
      color: light ? '#1e293b' : '#f1f5f9',
    },
    bubbleTextMine: { color: '#ffffff' },
    bubbleTextError: { color: light ? '#b91c1c' : '#fecaca' },
    typing: { flexDirection: 'row', gap: 5, paddingVertical: 13 },
    dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: 'rgba(196, 181, 253, 0.9)' },

    notice: {
      paddingHorizontal: 16,
      paddingBottom: 4,
      textAlign: 'center',
      fontFamily: fonts.semibold,
      fontSize: 12.5,
      color: light ? '#d97706' : '#fcd34d',
    },
    composer: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 8,
      paddingHorizontal: 12,
      paddingTop: 8,
      paddingBottom: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: light ? 'rgba(15, 23, 42, 0.102)' : 'rgba(255, 255, 255, 0.12)',
    },
    field: {
      flex: 1,
      minHeight: 40,
      justifyContent: 'center',
      borderRadius: 20,
      borderWidth: 1,
      borderColor: light ? 'rgba(71, 85, 105, 0.3)' : 'rgba(148, 163, 184, 0.35)',
      backgroundColor: light ? 'rgba(255, 255, 255, 0.85)' : 'rgba(255, 255, 255, 0.06)',
    },
    input: {
      maxHeight: 120,
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 10,
      fontFamily: fonts.regular,
      fontSize: 15.5,
      lineHeight: 20,
      color: light ? '#1e293b' : '#ffffff',
    },
    send: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: light ? '#475569' : '#4b5563',
    },
    sendPressed: { backgroundColor: light ? '#334155' : '#374151' },
    sendDisabled: { backgroundColor: light ? 'rgba(71, 85, 105, 0.35)' : 'rgba(75, 85, 99, 0.45)' },
    // The mic beside Send: a soft gray ring, filled while what is said goes to her.
    mic: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: light ? 'rgba(71, 85, 105, 0.35)' : 'rgba(148, 163, 184, 0.4)',
      backgroundColor: light ? 'rgba(71, 85, 105, 0.08)' : 'rgba(148, 163, 184, 0.12)',
    },
    micHearing: {
      backgroundColor: light ? '#475569' : '#4b5563',
      borderColor: light ? '#475569' : '#6b7280',
    },
    micPressed: { opacity: 0.75 },
    micDisabled: { opacity: 0.4 },
  });
};
