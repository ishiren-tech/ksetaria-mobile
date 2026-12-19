import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { Speech } from '../../../modules/ksetaria-speech';
import { familiarNickname } from './FamiliarAtHome';
import { useFamiliarChat } from './FamiliarChatProvider';
import { useSignedInUser } from '@/auth/AuthProvider';
import { activeFamiliarKey, type ActiveFamiliar } from '@/lib/familiar';
import {
  familiarSpeakingUntil,
  resetFamiliarAudioMode,
  stopFamiliarVoice,
} from '@/lib/familiarVoice';
import { findWakePhrase, withoutWakePhrase } from '@/lib/wakePhrase';

/*
 * "Qurinoa": while the app is on screen it listens (on the device, through
 * modules/ksetaria-speech) for the familiar to be called. Called with a
 * question ("Qurinoa, what's on today?") the chat opens and the question
 * is sent; called alone, the chat opens, she greets, and what is said next is
 * sent. The words show in the message field as they are heard. After she
 * answers aloud she keeps listening a few seconds for a follow-up, with no
 * need to call her again.
 *
 * Her own voice is left out (she would hear herself), and nothing is heard
 * while she thinks. The microphone stops when the app leaves the screen; iOS
 * lets no app but Siri listen with the phone locked. It can be turned off with
 * the mic switch in the chat, on this device.
 *
 * The mic button beside Send listens on demand, without her name (and with
 * listening for her name off too): what is said next goes to her. Tapped
 * again, it stops.
 */

const WAKE_SETTING_KEY = 'ksetaria.familiarWake';
/** Her name as the recognizer is told to expect it, and as it is matched. */
const DEFAULT_NAMES = ['qurinoa'];
/** How long a pause ends what is being said to her. */
const SILENCE_MS = 1100;
/** After she is called, how long she waits for the question. */
const COMMAND_WAIT_MS = 10_000;
/** After she answers, how long she listens for a follow-up without being called. */
const FOLLOW_UP_MS = 8_000;
const TICK_MS = 250;

export type VoiceWake = {
  /** Speech recognition can be had on this device. */
  isAvailable: boolean;
  /** Listening for her name is on (this device's setting). */
  isEnabled: boolean;
  setEnabled: (on: boolean) => void;
  /** Microphone and speech recognition are allowed (false when refused). */
  isAllowed: boolean;
  /** The microphone is on, listening for her name. */
  isListening: boolean;
  /** She was called (or just answered): what is said now goes to her. */
  isHearing: boolean;
  /** The mic button: what is said next goes to her; while hearing, stops. */
  listenNow: () => void;
};

const VoiceWakeContext = createContext<VoiceWake | null>(null);
export const VoiceWakeProvider = VoiceWakeContext.Provider;

/** The chat's view of listening; null outside the launcher. */
export function useVoiceWake() {
  return useContext(VoiceWakeContext);
}

/** What she says when called by name alone. */
function answerLine(nickname: string) {
  return `Yes, I'm here. How can I help you, ${nickname}?`;
}

export function useFamiliarVoiceWake({
  openChat,
}: {
  /** Opens the chat; with a line, she says it instead of her usual greeting. */
  openChat: (greeting?: string) => void;
}): VoiceWake {
  const chat = useFamiliarChat();
  const { user, profile } = useSignedInUser();
  const queryClient = useQueryClient();
  const isAvailable = Platform.OS === 'ios' && Speech.isAvailable();

  const [isEnabled, setEnabledState] = useState(true);
  useEffect(() => {
    AsyncStorage.getItem(WAKE_SETTING_KEY)
      .then((value) => setEnabledState(value !== 'off'))
      .catch(() => {});
  }, []);
  const setEnabled = useCallback((on: boolean) => {
    setEnabledState(on);
    void AsyncStorage.setItem(WAKE_SETTING_KEY, on ? 'on' : 'off').catch(() => {});
  }, []);

  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => sub.remove();
  }, []);

  const [isAllowed, setAllowed] = useState(() => Speech.permissionState() !== 'denied');
  const [isListening, setListening] = useState(false);
  const [isHearing, setHearing] = useState(false);

  // Her names: Qurinoa, and the active familiar's own name if it is another.
  const names = useCallback(() => {
    const familiar = queryClient.getQueryData<ActiveFamiliar | null>(
      activeFamiliarKey(user.userId)
    );
    const name = familiar?.name?.trim().toLowerCase();
    return name && !DEFAULT_NAMES.includes(name) ? [...DEFAULT_NAMES, name] : DEFAULT_NAMES;
  }, [queryClient, user.userId]);

  // Turn the microphone on while the app is on screen and it is wanted.
  // The mic button turns it on for a moment even with listening for her name off.
  const [manual, setManual] = useState(false);
  const shouldListen = isAvailable && (isEnabled || manual) && appActive;
  useEffect(() => {
    if (!shouldListen) return;
    let cancelled = false;
    void (async () => {
      let permission = Speech.permissionState();
      if (permission === 'undetermined') permission = await Speech.requestPermissions();
      if (cancelled) return;
      setAllowed(permission === 'granted');
      if (permission !== 'granted') return;
      const heard = names().map((name) => name[0].toUpperCase() + name.slice(1));
      try {
        await Speech.start({
          contextualStrings: [...heard, ...heard.map((name) => `Hey ${name}`)],
          silenceMs: SILENCE_MS,
        });
      } catch (error) {
        if (__DEV__) console.warn('Qurinoa:', error);
      }
    })();
    return () => {
      cancelled = true;
      void Speech.stop().then(resetFamiliarAudioMode);
      setListening(false);
      setHearing(false);
    };
  }, [shouldListen, names]);

  // What is said to her, read through refs so the listener is set up once.
  const nickname = familiarNickname(profile);
  const live = useRef({ chat, openChat, names, nickname });
  useEffect(() => {
    live.current = { chat, openChat, names, nickname };
  });
  const state = useRef({
    /** Until when what is said goes to her without calling her (0: she must be called). */
    hearingUntil: 0,
    /** A question was sent by voice: once she has answered, she listens for a follow-up. */
    awaitingAnswer: false,
    wasBusy: false,
  });

  const submit = useCallback((words: string) => {
    const { chat } = live.current;
    chat.setDraft('');
    chat.sendText(words);
    state.current.hearingUntil = 0;
    state.current.awaitingAnswer = true;
    setHearing(false);
  }, []);

  useEffect(() => {
    const transcripts = Speech.onTranscript((text, isFinal) => {
      const { chat, openChat, names, nickname } = live.current;
      const now = Date.now();
      // Her own voice, or words while she thinks: not for her.
      if (familiarSpeakingUntil() || chat.isSending) return;
      const called = names();

      if (now < state.current.hearingUntil) {
        // Already listening to her: these words are for her.
        const words = withoutWakePhrase(text, called);
        state.current.hearingUntil = now + COMMAND_WAIT_MS;
        chat.setDraft(words);
        if (isFinal && words) submit(words);
        return;
      }

      // Otherwise only her name counts, and only once it has been said in full.
      if (!isFinal) return;
      const match = findWakePhrase(text, called);
      if (!match) return;
      if (match.rest) {
        if (!chat.isChatOpen) openChat();
        submit(match.rest);
      } else {
        // Called by name alone: she answers, then listens for what comes next.
        const line = answerLine(nickname);
        if (chat.isChatOpen) chat.greet(line);
        else openChat(line);
        state.current.hearingUntil = now + COMMAND_WAIT_MS;
        setHearing(true);
      }
    });
    const changes = Speech.onStateChange((listening) => {
      setListening(listening);
      // Turned on by the mic button: the wait for words starts once it hears.
      if (listening && state.current.hearingUntil) {
        state.current.hearingUntil = Date.now() + COMMAND_WAIT_MS;
      }
    });
    const errors = Speech.onError((message) => {
      if (__DEV__) console.warn('Qurinoa:', message);
    });
    return () => {
      transcripts?.remove();
      changes?.remove();
      errors?.remove();
    };
  }, [submit]);

  // Keeps time: her voice ending starts a fresh hearing (so none of it is taken
  // for words to her), opens the follow-up after an answer, and closes the
  // window when nothing more is said.
  useEffect(() => {
    if (!isListening) return;
    const tick = setInterval(() => {
      const { chat } = live.current;
      const now = Date.now();
      const busy = familiarSpeakingUntil() > 0 || chat.isSending;
      const current = state.current;
      if (busy) {
        // Waiting on her is not silence: the window stays open until she is done.
        if (current.hearingUntil) current.hearingUntil = now + COMMAND_WAIT_MS;
      } else if (current.wasBusy) {
        void Speech.reset();
        if (current.awaitingAnswer && chat.isChatOpen) {
          current.hearingUntil = now + FOLLOW_UP_MS;
          setHearing(true);
        }
        current.awaitingAnswer = false;
        // Nothing more to hear: the mic button's microphone goes off again.
        if (!current.hearingUntil) setManual(false);
      } else if (current.hearingUntil && now >= current.hearingUntil) {
        current.hearingUntil = 0;
        setHearing(false);
        // Done with what the mic button was for: the microphone goes off again.
        setManual(false);
      }
      current.wasBusy = busy;
    }, TICK_MS);
    return () => clearInterval(tick);
  }, [isListening]);

  const listenNow = useCallback(() => {
    if (!isAvailable) return;
    if (Speech.permissionState() === 'denied') {
      // Refused before: only Settings can allow it now.
      void Linking.openSettings();
      return;
    }
    const current = state.current;
    if (current.hearingUntil) {
      current.hearingUntil = 0;
      current.awaitingAnswer = false;
      setHearing(false);
      setManual(false);
      return;
    }
    // She stops talking to listen.
    if (familiarSpeakingUntil()) stopFamiliarVoice();
    current.hearingUntil = Date.now() + COMMAND_WAIT_MS;
    setHearing(true);
    if (Speech.isActive()) void Speech.reset();
    else setManual(true);
  }, [isAvailable]);

  return { isAvailable, isEnabled, setEnabled, isAllowed, isListening, isHearing, listenNow };
}
