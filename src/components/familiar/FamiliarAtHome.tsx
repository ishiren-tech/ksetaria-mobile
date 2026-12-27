import * as Haptics from 'expo-haptics';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AppState, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  css,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { Pressable } from '@/components/Pressable';
import { useSignedInUser } from '@/auth/AuthProvider';
import { useHomeTasks } from '@/components/home/HomeWidgets';
import { Text } from '@/components/ui';
import { getRoutines } from '@/lib/api';
import { markFamiliarIntroduced, type ActiveFamiliar } from '@/lib/familiar';
import {
  pickAmbientLine,
  pickGreeting,
  pickIntroduction,
  pickTapLine,
  tapLines,
} from '@/lib/familiars/dialogs';
import { QURINOA_PRESENTATION } from '@/lib/familiars/qurinoa';
import { getUpcomingHolidays } from '@/lib/holidays';
import { queryKeys, useCustomHolidays, usePublicHolidays, useReminderList } from '@/lib/queries';
import { hasRoutinesAccess } from '@/lib/routines';
import { fonts } from '@/theme';

import { useFamiliarChat, type FamiliarUtterance } from './FamiliarChatProvider';
import { FamiliarStage } from './FamiliarStage';

/*
 * The user's familiar at home in its spot, after ksetaria-web's
 * FamiliarAtHome, FamiliarSpeechBubble and FamiliarAmbientDialog: at rest it
 * idles, thinks while a chat reply is on its way, and talks while it has
 * something to say; tapping it makes it flinch, and tapped too often in a
 * row it sulks. Its speech bubble floats up to its left. It introduces itself
 * the first time, greets the user once per sign-in, then remarks on their
 * day every minute or so.
 */

const PRESENTATION = QURINOA_PRESENTATION;
const BUBBLE_MIN_MS = 6000;
/** Less talking than this after a line's opening face isn't worth switching to. */
const MIN_TALK_AFTER_FACE_MS = 500;
const BUBBLE_MS_PER_CHARACTER = 55;
const BUBBLE_MAX_MS = 30000;
/** How long the bubble stays after its voice ends, at the least. */
const BUBBLE_AFTER_VOICE_MS = 2000;
const GREETING_DELAY_MS = 1500;
const GREETING_RETRY_MS = 3000;
const GREETING_GIVE_UP_MS = 60000;
const AMBIENT_INTERVAL_MS = 60 * 1000;
const DEFAULT_NICKNAME = 'adventurer';
/** Her way in each time Home opens: from past the left edge of the screen. */
const ENTER_DELAY_MS = 120;
const ENTER_MS = 800;

/** Users greeted this sign-in. */
const greeted = new Set<string>();

/**
 * The face it has while saying each line, as if saying it aloud, or null when
 * it isn't speaking: a line said with an expression opens with that face (a
 * gasp, a smile) and is talked the rest of the way. Only a line said while she
 * is on screen: the last one from before (Home or the chat opening again) is
 * already said, and saying it again would move her mouth with nothing to show
 * for it.
 */
export function useSpeakingFace(utterance: FamiliarUtterance | null) {
  const [face, setFace] = useState<string | null>(null);
  const [alreadySaid] = useState(() => utterance?.id ?? null);
  useEffect(() => {
    if (!utterance || utterance.id === alreadySaid || !utterance.content.trim()) return;
    const { msPerCharacter, minMs, maxMs } = PRESENTATION.speaking;
    // As long as its voice takes to say it, or else as long as reading it aloud would.
    const ms =
      utterance.voiceMs ??
      Math.min(maxMs, Math.max(minMs, utterance.content.length * msPerCharacter));
    const { faceMs, ...faces } = PRESENTATION.lineFaces;
    const opening: string | undefined = faces[utterance.expression as keyof typeof faces];
    const talks: Record<string, string> = PRESENTATION.lineTalk;
    const talk = talks[utterance.expression] ?? PRESENTATION.expressions.speak;
    // A line too short to talk after its face just holds the face.
    const talksAfter = opening ? ms - faceMs >= MIN_TALK_AFTER_FACE_MS : false;
    const timers = [setTimeout(() => setFace(opening ?? talk), 0)];
    if (talksAfter) timers.push(setTimeout(() => setFace(talk), faceMs));
    timers.push(setTimeout(() => setFace(null), opening ? Math.max(ms, faceMs) : ms));
    return () => timers.forEach(clearTimeout);
  }, [utterance, alreadySaid]);
  return face;
}

/** What the familiar calls the user: their nickname, else their name, else "adventurer". */
export function familiarNickname(profile: { nickname?: string; fullname?: string } | null) {
  return (
    String(profile?.nickname ?? '').trim() ||
    String(profile?.fullname ?? '').trim() ||
    DEFAULT_NICKNAME
  );
}

/**
 * A tap is a fresh flinch, felt as a buzz (and `onTap`, as she cries out); left
 * alone it recovers, or after too many in a row, sulks.
 */
export function useClickReaction(onTap?: () => void) {
  const [reaction, setReaction] = useState<string | null>(null);
  const [reactionKey, setReactionKey] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const streak = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  const { click, sulk } = PRESENTATION.reactions;
  const onPress = () => {
    // A tap you can feel, as she flinches.
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onTap?.();
    streak.current += 1;
    setReaction(click.expression);
    setReactionKey((key) => key + 1);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const sulks = streak.current >= sulk.afterClicks;
      streak.current = 0;
      if (!sulks) return setReaction(null);
      setReaction(sulk.expression);
      timer.current = setTimeout(() => setReaction(null), sulk.ms);
    }, click.recoverMs);
  };
  return { reaction, reactionKey, onPress };
}

export type SpotLayout = { width: number; height: number; x: number };

export function FamiliarAtHome({
  familiar,
  isFamiliarSettled,
  spot,
  enter = true,
}: {
  familiar: ActiveFamiliar | null | undefined;
  isFamiliarSettled: boolean;
  /** Her spot's size, and where its left edge sits on screen. */
  spot: SpotLayout;
  /** Come in from the left as Home opens; not when the rift's reveal has just set her here. */
  enter?: boolean;
}) {
  const chat = useFamiliarChat();
  // Her cries at a tap are ready before the first tap, so they come with the flinch.
  const { prepare, isVoiceOn, hasConsent } = chat;
  const dialogs = familiar?.dialogs;
  useEffect(() => {
    if (!isVoiceOn || !hasConsent) return;
    const { lines, expression } = tapLines(dialogs);
    for (const line of lines) prepare(line, expression);
  }, [prepare, isVoiceOn, hasConsent, dialogs]);
  // Talking only while she says what her bubble shows: no bubble, no words, no talking.
  const speakingFace = useSpeakingFace(chat.utterance);
  const speaking = Boolean(speakingFace && chat.bubble?.content.trim());
  const { reaction, reactionKey, onPress } = useClickReaction(() => {
    const cry = pickTapLine(familiar?.dialogs);
    if (cry) chat.exclaim(cry.text, cry.expression);
  });

  // A new question outranks the last answer, so busy wins over speaking.
  const resting = chat.isSending
    ? PRESENTATION.expressions.busy
    : speaking && speakingFace
      ? speakingFace
      : PRESENTATION.expressions.idle;

  // Each time Home opens she comes in from off the left edge of the screen,
  // easing into her spot with a little overshoot.
  const reduceMotion = useReducedMotion();
  const [entering] = useState(enter && !reduceMotion);
  const enterX = useSharedValue(entering ? -(spot.x + spot.width) : 0);
  useEffect(() => {
    if (!entering) return;
    enterX.set(
      withDelay(
        ENTER_DELAY_MS,
        withTiming(0, { duration: ENTER_MS, easing: Easing.out(Easing.back(1.1)) })
      )
    );
  }, [entering, enterX]);
  const enterStyle = useAnimatedStyle(() => ({ transform: [{ translateX: enterX.get() }] }));

  return (
    <>
      {/* While the chat (or Focus) has her she is there, not here. */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          enterStyle,
          (chat.isChatOpen || chat.isElsewhere) && styles.away,
        ]}>
        <FamiliarStage
          expression={reaction ?? resting}
          expressionKey={reactionKey}
          onCharacterPress={onPress}
          // Awake again as she is flown home, so she is current when shown.
          paused={
            (chat.isChatOpen && !chat.isChatClosing) || (chat.isElsewhere && !chat.isComingHome)
          }
        />
      </Animated.View>
      <SpeechBubble spot={spot} />
      {familiar?.dialogs ? (
        <AmbientDialog familiar={familiar} isFamiliarSettled={isFamiliarSettled} />
      ) : null}
    </>
  );
}

// --- Speech bubble ------------------------------------------------------------------

const TAIL_BASE = 19.2;
const TAIL_REACH = 20;
/** The tail's slant across, and how far in from the bubble's left edge its base ends. */
const TAIL_WIDTH = TAIL_BASE / 2 + TAIL_REACH;
const TAIL_FROM_EDGE = 42.4;
/** Where the tail's tip sits, across from the bubble's left edge. */
const TAIL_TIP_X = TAIL_FROM_EDGE - TAIL_WIDTH + 2;
// A comic-book speech balloon: all white, outline included.
const BUBBLE_FILL = '#ffffff';
const BUBBLE_EDGE = '#ffffff';
/** The widest the bubble grows, and the least room it is ever given. */
const BUBBLE_MAX_WIDTH = 360;
const BUBBLE_MIN_ROOM = 200;

const rise = css.keyframes({
  '0%': { opacity: 0.45, transform: [{ translateY: 0 }] },
  '30%': { opacity: 1, transform: [{ translateY: -4 }] },
  '60%': { opacity: 0.45, transform: [{ translateY: 0 }] },
  '100%': { opacity: 0.45, transform: [{ translateY: 0 }] },
});

function SpeechBubble({ spot }: { spot: SpotLayout }) {
  const { bubble, dismissBubble, isSending } = useFamiliarChat();
  const reduceMotion = useReducedMotion();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const open = isSending || Boolean(bubble);
  // Where her spot sits on screen, read again whenever the bubble opens: Home
  // can be laid out while the page is still sliding in from the sidebar, and
  // a position taken then is off by the slide.
  const frame = useRef<ComponentRef<typeof View>>(null);
  const [spotX, setSpotX] = useState<number | null>(null);
  useEffect(() => {
    if (!open) return;
    frame.current?.measureInWindow((x) => setSpotX(x));
  }, [open]);

  // Each reply stays up long enough to read, and past the end of its voice; a
  // tap on it dismisses it.
  useEffect(() => {
    if (!bubble) return;
    const toRead = Math.min(
      BUBBLE_MAX_MS,
      Math.max(BUBBLE_MIN_MS, bubble.content.length * BUBBLE_MS_PER_CHARACTER)
    );
    const ms = Math.max(toRead, (bubble.voiceMs ?? 0) + BUBBLE_AFTER_VOICE_MS);
    const timer = setTimeout(dismissBubble, ms);
    return () => clearTimeout(timer);
  }, [bubble, dismissBubble]);

  // Always on her right: it opens down and to the right from just off her
  // lower right rim (in rig units from the frame's centre, her body's centre
  // is 230 below and that rim 425 across and 357 further down), which leaves
  // it most of the screen's width, so a line reads as a line, not a column.
  const unit = Math.min(spot.width / 1500, spot.height / 1860);
  const tipX = spot.width / 2 + 425 * unit;
  const tipY = spot.height / 2 + (230 + 357) * unit;
  const left = tipX - TAIL_TIP_X;
  // Room to the screen's right edge, and never so little that a line becomes
  // a column. The bubble fits its words within it.
  const room = Math.max(
    BUBBLE_MIN_ROOM,
    Math.min(BUBBLE_MAX_WIDTH, screenWidth - ((spotX ?? spot.x) + left) - 10)
  );
  const placement = { left, top: tipY + TAIL_REACH - 1.5, width: room };
  const isError = Boolean(bubble?.isError);
  const fill = isError ? '#fff1f2' : BUBBLE_FILL;
  const edge = isError ? '#b91c1c' : BUBBLE_EDGE;

  return (
    <View ref={frame} collapsable={false} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <View pointerEvents="box-none" style={[styles.bubbleRoom, placement]}>
        <Animated.View
          pointerEvents={open ? 'auto' : 'none'}
          accessibilityLiveRegion="polite"
          accessibilityLabel={`${PRESENTATION.name} says`}
          style={[
            styles.bubble,
            {
              transformOrigin: 'top left',
              borderColor: edge,
              backgroundColor: fill,
              opacity: open ? 1 : 0,
              transform: [
                { translateX: open ? 0 : -8 },
                { translateY: open ? 0 : -8 },
                { scale: open ? 1 : 0.88 },
              ],
              transitionProperty: ['opacity', 'transform'],
              transitionDuration: open ? 300 : 180,
            },
          ]}>
          <Pressable
            onPress={dismissBubble}
            accessibilityRole="button"
            accessibilityLabel="Dismiss">
            {isSending ? (
              <View style={styles.thinking}>
                {[0, 1, 2].map((index) => (
                  <Animated.View
                    key={index}
                    style={[
                      styles.dot,
                      !reduceMotion && {
                        animationName: rise,
                        animationDuration: '1.1s',
                        animationDelay: `${index * 0.15}s`,
                        animationIterationCount: 'infinite',
                        animationTimingFunction: 'ease-in-out',
                      },
                    ]}
                  />
                ))}
              </View>
            ) : (
              <ScrollView style={{ maxHeight: Math.min(240, screenHeight * 0.38) }} bounces={false}>
                <Text style={[styles.bubbleText, isError && styles.bubbleErrorText]}>
                  {bubble?.content}
                </Text>
              </ScrollView>
            )}
          </Pressable>
          {/* The tail on the bubble's top edge, its tip up and to the left at her:
          drawn in the edge colour, then the fill a hair smaller on top. */}
          <View
            pointerEvents="none"
            style={[
              styles.tail,
              {
                width: TAIL_WIDTH,
                height: TAIL_REACH,
                left: TAIL_TIP_X,
                top: -TAIL_REACH + 1.5,
              },
            ]}>
            <Svg width={TAIL_WIDTH} height={TAIL_REACH}>
              <Path
                d={`M${TAIL_WIDTH - TAIL_BASE} ${TAIL_REACH} L${TAIL_WIDTH} ${TAIL_REACH} L0 0 Z`}
                fill={edge}
              />
              <Path
                d={`M${TAIL_WIDTH - TAIL_BASE + 2.5} ${TAIL_REACH} L${TAIL_WIDTH - 2.5} ${TAIL_REACH} L4 4.5 Z`}
                fill={fill}
              />
            </Svg>
          </View>
        </Animated.View>
      </View>
    </View>
  );
}

// --- Speaking up on its own ---------------------------------------------------------

function AmbientDialog({
  familiar,
  isFamiliarSettled,
}: {
  familiar: ActiveFamiliar;
  isFamiliarSettled: boolean;
}) {
  const { say } = useFamiliarChat();
  const { user, profile } = useSignedInUser();
  const queryClient = useQueryClient();
  const dialogs = familiar.dialogs;
  const unintroducedId = familiar.hasIntroduced ? null : familiar.id;

  // What it knows about the user's day, read when it is time to talk.
  const { todayTasks } = useHomeTasks();
  const today = new Date();
  const reminders = useReminderList({ year: today.getFullYear(), month: today.getMonth() + 1 });
  const year = today.getFullYear();
  const publicHolidays = usePublicHolidays([year, year + 1]);
  const customHolidays = useCustomHolidays(year);
  const routines = useQuery({
    queryKey: queryKeys.routines(user.userId),
    queryFn: () => getRoutines(user.userId),
    enabled: hasRoutinesAccess(user.subscription),
  });
  const holidays = useMemo(
    () =>
      publicHolidays.isSuccess
        ? getUpcomingHolidays(publicHolidays.data ?? {}, customHolidays.data ?? [])
        : null,
    [publicHolidays.isSuccess, publicHolidays.data, customHolidays.data]
  );
  const day = useRef({
    tasks: todayTasks,
    reminders: reminders.data,
    routines: routines.data,
    holidays,
  });
  useEffect(() => {
    day.current = {
      tasks: todayTasks,
      reminders: reminders.data,
      routines: routines.data,
      holidays,
    };
  }, [todayTasks, reminders.data, routines.data, holidays]);

  const nickname = familiarNickname(profile);

  // The opening line: its introduction if still owed (which stands in for the
  // greeting), else a greeting once per sign-in. The introduction is recorded
  // only once said, so one that never gets a word in is tried again.
  const introducedId = useRef<string | null>(null);
  useEffect(() => {
    if (!isFamiliarSettled) return;
    const introducingId = unintroducedId !== introducedId.current ? unintroducedId : null;
    if (!introducingId && greeted.has(user.userId)) return;

    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tryOpening = () => {
      const introduction = introducingId ? pickIntroduction(dialogs, nickname) : null;
      const line = introduction
        ? { text: introduction, expression: 'normal' as const }
        : pickGreeting(dialogs, new Date(), nickname);
      if (line && !say(line.text, line.expression)) {
        if (Date.now() - startedAt < GREETING_GIVE_UP_MS) {
          timer = setTimeout(tryOpening, GREETING_RETRY_MS);
        }
        return;
      }
      greeted.add(user.userId);
      if (introduction && introducingId) {
        introducedId.current = introducingId;
        markFamiliarIntroduced(user.userId, introducingId)
          .then((updated) => queryClient.setQueryData(['familiar', user.userId, 'active'], updated))
          .catch(() => undefined);
      }
    };
    timer = setTimeout(tryOpening, GREETING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [say, dialogs, isFamiliarSettled, unintroducedId, user.userId, nickname, queryClient]);

  // A remark every minute or so, skipped while the app is in the background.
  const lastLine = useRef<string | null>(null);
  useEffect(() => {
    const interval = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      const context = {
        now: new Date(),
        tasks: day.current.tasks ?? [],
        reminders: day.current.reminders ?? [],
        routines: day.current.routines ?? [],
        holidays: day.current.holidays,
      };
      const line = pickAmbientLine(dialogs, context, lastLine.current);
      if (line && say(line)) lastLine.current = line;
    }, AMBIENT_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [say, dialogs]);

  return null;
}

const styles = StyleSheet.create({
  away: { opacity: 0 },
  // The space the bubble may take; the bubble itself is only as wide as its words.
  bubbleRoom: { position: 'absolute', alignItems: 'flex-start' },
  bubble: {
    maxWidth: '100%',
    minWidth: 64,
    paddingTop: 12,
    paddingHorizontal: 16.8,
    paddingBottom: 12.8,
    borderRadius: 20,
    borderWidth: 2.5,
    // A hard offset shadow, as a comic panel's.
    boxShadow: '3px 4px 0 rgba(0, 0, 0, 0.55)',
  },
  bubbleText: {
    fontFamily: fonts.comic,
    fontSize: 16,
    lineHeight: 21,
    color: '#14121c',
  },
  bubbleErrorText: { color: '#991b1b' },
  thinking: { flexDirection: 'row', gap: 6, paddingVertical: 6.4, paddingHorizontal: 3.2 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#14121c',
  },
  // Over the border it hangs from, so the bubble opens into its tail.
  tail: { position: 'absolute' },
});
