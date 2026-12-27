import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { ApiError } from '@/lib/api';
import {
  activeFamiliarKey,
  FAMILIAR_ERROR_FALLBACK,
  familiarEnergy,
  getFamiliarUsage,
  isFamiliarBalanceLow,
  sendFamiliarMessage,
  type FamiliarChatResult,
  hasFamiliarAccess,
  type ActiveFamiliar,
  type FamiliarChatTurn,
  type FamiliarExpression,
} from '@/lib/familiar';
import {
  loadFamiliarVoiceOn,
  saveFamiliarVoiceOn,
  prepareFamiliarLine,
  speakFamiliarLine,
  stopFamiliarVoice,
} from '@/lib/familiarVoice';
import { useFamiliarConsent } from '@/lib/familiarConsent';
import { queryKeys } from '@/lib/queries';

/*
 * The familiar conversation, after ksetaria-web's FamiliarChatProvider. One
 * transcript for the whole signed-in app, so it survives moving between pages.
 * The web keeps it for the browser tab; here it lasts until the app is closed
 * or the user signs out.
 *
 * It also carries what the familiar says out loud on Home: the last reply,
 * or a line of its own (`say`), shown in its speech bubble, and an
 * `utterance` it can be animated speaking.
 */

/** How many turns go back to the API as context. */
const MAX_HISTORY_MESSAGES = 20;
/** What she hums aloud while she thinks of a reply (heard only, not shown). */
const THINKING_LINE = 'Mmmm...';

/** How long a line waits for its voice before it is shown without it. */
const VOICE_WAIT_MS = 6000;
/** Stops a long conversation from growing without bound. */
const MAX_MESSAGES = 60;

/** A line the familiar says aloud, and the face it says it with. */
export type FamiliarUtterance = {
  id: string;
  content: string;
  expression: FamiliarExpression;
  /** How long its voice takes to say it, when said aloud: the face talks exactly that long. */
  voiceMs?: number;
};

export type FamiliarMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isError?: boolean;
  /** Its line on opening the chat: shown, but not sent back to the API as context. */
  isGreeting?: boolean;
  /** How long its voice takes to say it, when said aloud: the bubble stays up at least that long. */
  voiceMs?: number;
};

type FamiliarChatValue = {
  messages: FamiliarMessage[];
  draft: string;
  setDraft: (text: string) => void;
  isSending: boolean;
  isLowBalance: boolean;
  /** This month's allowance left, 0 to 1, for the energy bar; null while unknown. */
  energy: number | null;
  send: () => void;
  /** Sends words said aloud (heard after "Qurinoa"), as if typed and sent. */
  sendText: (text: string) => void;
  /** What the speech bubble shows, if anything. */
  bubble: FamiliarMessage | null;
  dismissBubble: () => void;
  /** The last thing the familiar said aloud and the face it said it with, for it to be animated saying. */
  utterance: FamiliarUtterance | null;
  /** Whether the user lets it use OpenAI (lib/familiarConsent). */
  hasConsent: boolean;
  /** Whether the chat should ask for that leave now. */
  needsConsent: boolean;
  /** Whether it speaks its lines aloud, on this device. */
  isVoiceOn: boolean;
  setVoiceOn: (on: boolean) => void;
  /** A line of its own, kept out of the chat; never interrupts. Returns whether it spoke. */
  say: (text: string, expression?: FamiliarExpression) => boolean;
  /** Gets a line's voice ready ahead of time (a cry at a tap can't wait for it). */
  prepare: (text: string, expression?: FamiliarExpression) => void;
  /**
   * Its cry when tapped: said at once, over whatever it was saying, in the Home
   * bubble unless the chat is open (there it is only heard and seen).
   */
  exclaim: (text: string, expression?: FamiliarExpression) => void;
  /** Its line as the chat opens, at the end of the conversation and said aloud. */
  greet: (text: string) => void;
  /** Whether the chat screen is open: replies then stay in it, not the Home bubble. */
  isChatOpen: boolean;
  setChatOpen: (open: boolean) => void;
  /**
   * The chat is flying her back to Home: Home wakes its own copy of her
   * (still hidden) so it is drawing her as she is now when it is shown.
   */
  isChatClosing: boolean;
  setChatClosing: (closing: boolean) => void;
  /**
   * Another page has flown her over from Home (Focus): Home hides its copy and
   * she keeps her lines to herself, as while the chat is open.
   */
  isElsewhere: boolean;
  setElsewhere: (elsewhere: boolean) => void;
  /** That page is flying her back: Home wakes its copy (still hidden) to land on. */
  isComingHome: boolean;
  setComingHome: (comingHome: boolean) => void;
  /** Home tells it how to find her there, so the chat can bring her forward from it. */
  setHomeSpotMeasure: (measure: (() => Promise<SpotRect | null>) | null) => void;
  /** Where she stands on Home right now, if she is there. */
  measureHomeSpot: () => Promise<SpotRect | null>;
};

export type SpotRect = { x: number; y: number; width: number; height: number };

const FamiliarChatContext = createContext<FamiliarChatValue | null>(null);

let messageCounter = 0;
const nextId = () => `familiar-msg-${Date.now()}-${(messageCounter += 1)}`;

/** Which lists each of the familiar's tools changes, so they show the change at once. */
const TOOL_KEYS: Record<string, (userId: string) => readonly unknown[]> = {
  createReminder: queryKeys.remindersAll,
  updateReminder: queryKeys.remindersAll,
  createDailyLog: queryKeys.dailyLogsAll,
  updateDailyLog: queryKeys.dailyLogsAll,
  createNote: queryKeys.notes,
  updateNote: queryKeys.notes,
  createCustomHoliday: (userId) => ['customHolidays', userId],
  updateCustomHoliday: (userId) => ['customHolidays', userId],
};

export function FamiliarChatProvider({ children }: { children: ReactNode }) {
  const { state } = useAuth();
  const userId = state.status === 'signed-in' ? state.user.userId : null;
  const hasAccess = state.status === 'signed-in' && hasFamiliarAccess(state.user.subscription);
  // Her replies and her voice are OpenAI's: without the user's leave she only
  // shows her own lines, and nothing is sent.
  const { isGiven: hasConsent, isKnown: isConsentKnown } = useFamiliarConsent();
  const canSpeak = hasAccess && hasConsent;
  const queryClient = useQueryClient();

  const [messages, setMessages] = useState<FamiliarMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [usage, setUsage] = useState<FamiliarChatResult['usage'] | null>(null);
  const [history, setHistory] = useState<FamiliarChatTurn[]>([]);
  const [bubble, setBubbleState] = useState<FamiliarMessage | null>(null);
  const [utterance, setUtterance] = useState<FamiliarChatValue['utterance']>(null);
  // Everything it says is said aloud too, in its own voice, unless turned off here.
  const [isVoiceOn, setVoiceOnState] = useState(true);
  useEffect(() => {
    void loadFamiliarVoiceOn().then(setVoiceOnState);
  }, []);
  const setVoiceOn = useCallback((on: boolean) => {
    setVoiceOnState(on);
    void saveFamiliarVoiceOn(on);
    if (!on) stopFamiliarVoice();
  }, []);
  useEffect(() => {
    if (!utterance) stopFamiliarVoice();
  }, [utterance]);

  // Each line waits for its voice, then its words, its face and its voice all
  // start together and last as long as the voice. Read through a ref, so the
  // callbacks built on it stay the same as the setting loads or changes.
  const voiceRef = useRef({ isVoiceOn, canSpeak, userId });
  // Before the other effects, which may ask for a line as consent is given.
  useLayoutEffect(() => {
    voiceRef.current = { isVoiceOn, canSpeak, userId };
  }, [isVoiceOn, canSpeak, userId]);
  useEffect(() => {
    if (!canSpeak) stopFamiliarVoice();
  }, [canSpeak]);
  /** Bumped by every line: one still waiting on its voice knows when a newer one came. */
  const deliveryRef = useRef(0);
  /** Whether a line is waiting on its voice, so `say` doesn't talk over it. */
  const waitingRef = useRef(false);
  const deliver = useCallback(
    async (
      content: string,
      expression: FamiliarExpression,
      show: (timing: { voiceMs?: number; isLatest: boolean }) => void
    ) => {
      const ticket = ++deliveryRef.current;
      const voice = voiceRef.current;
      if (!voice.isVoiceOn || !voice.canSpeak || !voice.userId) {
        waitingRef.current = false;
        stopFamiliarVoice();
        show({ isLatest: true });
        return;
      }
      waitingRef.current = true;
      const familiar = queryClient.getQueryData<ActiveFamiliar | null>(
        activeFamiliarKey(voice.userId)
      );
      const voiceMs = await speakFamiliarLine(
        voice.userId,
        { id: familiar?.id ?? 'familiar', voiceKey: familiar?.voiceKey },
        content,
        expression,
        { waitMs: VOICE_WAIT_MS }
      );
      const isLatest = ticket === deliveryRef.current;
      if (isLatest) waitingRef.current = false;
      show({ voiceMs: voiceMs ?? undefined, isLatest });
    },
    [queryClient]
  );
  // Read by `say` the moment it is called, so it never talks over anything.
  const bubbleRef = useRef<FamiliarMessage | null>(null);
  const sendingRef = useRef(false);
  const [isChatOpen, setChatOpenState] = useState(false);
  const [isChatClosing, setChatClosing] = useState(false);
  const chatOpenRef = useRef(false);
  const [isElsewhere, setElsewhereState] = useState(false);
  const [isComingHome, setComingHome] = useState(false);
  const elsewhereRef = useRef(false);
  const setElsewhere = useCallback((elsewhere: boolean) => {
    elsewhereRef.current = elsewhere;
    setElsewhereState(elsewhere);
    setComingHome(false);
  }, []);
  const homeSpotMeasure = useRef<(() => Promise<SpotRect | null>) | null>(null);
  const setHomeSpotMeasure = useCallback((measure: (() => Promise<SpotRect | null>) | null) => {
    homeSpotMeasure.current = measure;
  }, []);
  const measureHomeSpot = useCallback(
    () => homeSpotMeasure.current?.() ?? Promise.resolve(null),
    []
  );

  const setBubble = useCallback((next: FamiliarMessage | null) => {
    bubbleRef.current = next;
    setBubbleState(next);
  }, []);
  const dismissBubble = useCallback(() => setBubble(null), [setBubble]);

  // The energy bar is filled from the API each time the chat opens, so it is
  // right before anything is said; each reply then brings the new figure.
  useEffect(() => {
    if (!isChatOpen || !userId || !hasAccess) return;
    let cancelled = false;
    getFamiliarUsage(userId)
      .then((next) => !cancelled && setUsage(next))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isChatOpen, userId, hasAccess]);

  const setChatOpen = useCallback(
    (open: boolean) => {
      chatOpenRef.current = open;
      setChatOpenState(open);
      setChatClosing(false);
      // The reply is in the chat now; no need to show it twice.
      if (open) setBubble(null);
    },
    [setBubble]
  );

  const say = useCallback(
    (text: string, expression: FamiliarExpression = 'normal') => {
      const content = String(text ?? '').trim();
      const isBusy =
        sendingRef.current ||
        chatOpenRef.current ||
        elsewhereRef.current ||
        bubbleRef.current ||
        waitingRef.current;
      if (!content || isBusy) return false;
      void deliver(content, expression, ({ voiceMs, isLatest }) => {
        // Gone quiet if, while it waited, a newer line came, a question was
        // asked or the chat opened.
        if (!isLatest) return;
        if (sendingRef.current || chatOpenRef.current) {
          stopFamiliarVoice();
          return;
        }
        const line: FamiliarMessage = { id: nextId(), role: 'assistant', content, voiceMs };
        setBubble(line);
        setUtterance({ id: line.id, content, expression, voiceMs });
      });
      return true;
    },
    [setBubble, deliver]
  );

  const prepare = useCallback(
    (text: string, expression: FamiliarExpression = 'normal') => {
      const voice = voiceRef.current;
      if (!voice.isVoiceOn || !voice.canSpeak || !voice.userId || !text.trim()) return;
      const familiar = queryClient.getQueryData<ActiveFamiliar | null>(
        activeFamiliarKey(voice.userId)
      );
      void prepareFamiliarLine(
        voice.userId,
        { id: familiar?.id ?? 'familiar', voiceKey: familiar?.voiceKey },
        text.trim(),
        expression
      );
    },
    [queryClient]
  );

  const exclaim = useCallback(
    (text: string, expression: FamiliarExpression = 'normal') => {
      const content = String(text ?? '').trim();
      if (!content) return;
      void deliver(content, expression, ({ voiceMs, isLatest }) => {
        if (!isLatest) return;
        const line: FamiliarMessage = { id: nextId(), role: 'assistant', content, voiceMs };
        if (!chatOpenRef.current) setBubble(line);
        setUtterance({ id: line.id, content, expression, voiceMs });
      });
    },
    [setBubble, deliver]
  );

  // Her "Mmmm..." while she thinks, got ready as the chat opens so it is heard at once.
  useEffect(() => {
    if (isChatOpen && canSpeak) prepare(THINKING_LINE);
  }, [isChatOpen, canSpeak, prepare]);

  /** Hums aloud while a reply is on its way; the reply, when it comes, cuts it off. */
  const hum = useCallback(() => {
    const voice = voiceRef.current;
    if (!voice.isVoiceOn || !voice.canSpeak || !voice.userId) return;
    const familiar = queryClient.getQueryData<ActiveFamiliar | null>(
      activeFamiliarKey(voice.userId)
    );
    void speakFamiliarLine(
      voice.userId,
      { id: familiar?.id ?? 'familiar', voiceKey: familiar?.voiceKey },
      THINKING_LINE,
      'normal'
    );
  }, [queryClient]);

  // One greeting per opening: an earlier one with nothing said since is replaced.
  const greet = useCallback(
    (text: string) => {
      const content = String(text ?? '').trim();
      // Opened by "Qurinoa, ..." the question is already on its way: no greeting over it.
      if (!content || sendingRef.current) return;
      void deliver(content, 'normal', ({ voiceMs, isLatest }) => {
        if (!isLatest) return;
        const line: FamiliarMessage = {
          id: nextId(),
          role: 'assistant',
          content,
          isGreeting: true,
          voiceMs,
        };
        setMessages((current) =>
          [...(current.at(-1)?.isGreeting ? current.slice(0, -1) : current), line].slice(
            -MAX_MESSAGES
          )
        );
        setUtterance({ id: line.id, content, expression: 'normal', voiceMs });
      });
    },
    [deliver]
  );

  // A different account (or none) starts a fresh conversation.
  const [owner, setOwner] = useState(userId);
  if (owner !== userId) {
    setOwner(userId);
    setMessages([]);
    setDraft('');
    setUsage(null);
    setHistory([]);
    setBubbleState(null);
    setUtterance(null);
  }

  const append = (message: FamiliarMessage) =>
    setMessages((current) => [...current, message].slice(-MAX_MESSAGES));

  // Into the chat, and the Home bubble when the chat isn't open to show it,
  // as its voice starts. Always kept in the chat, even if a newer line (a tap)
  // came while it waited; only then is it neither shown in the bubble nor said.
  const showReply = (reply: FamiliarMessage) =>
    deliver(reply.content, 'normal', ({ voiceMs, isLatest }) => {
      const shown = { ...reply, voiceMs };
      append(shown);
      if (!isLatest) return;
      if (!chatOpenRef.current) setBubble(shown);
      setUtterance({ id: shown.id, content: shown.content, expression: 'normal', voiceMs });
    });

  const send = useCallback(
    async (said?: string) => {
      const text = (said ?? draft).trim();
      if (!text || isSending || !userId) return;
      // Said aloud before consent: kept in the field until the user has chosen.
      if (!hasConsent) {
        setDraft(text);
        return;
      }

      append({ id: nextId(), role: 'user', content: text });
      setDraft('');
      setIsSending(true);
      sendingRef.current = true;
      // A new question clears the last answer from the bubble.
      setBubble(null);
      hum();

      try {
        const result = await sendFamiliarMessage(userId, text, history);
        const reply = String(result?.reply ?? '').trim() || FAMILIAR_ERROR_FALLBACK;
        setUsage(result?.usage ?? null);
        const replyMessage: FamiliarMessage = { id: nextId(), role: 'assistant', content: reply };
        // Still thinking until its voice is ready, then it answers aloud.
        await showReply(replyMessage);
        setHistory(
          [
            ...history,
            { role: 'user' as const, content: text },
            { role: 'assistant' as const, content: reply },
          ].slice(-MAX_HISTORY_MESSAGES)
        );

        const touched = new Set(
          (result?.actions ?? [])
            .filter((action) => action?.ok && TOOL_KEYS[action.tool])
            .map((action) => TOOL_KEYS[action.tool])
        );
        touched.forEach((key) => void queryClient.invalidateQueries({ queryKey: key(userId) }));
      } catch (caught) {
        // Spent: the bar empties.
        if (caught instanceof ApiError && caught.statusCode === 429) {
          setUsage((current) =>
            current && current.limit !== null ? { ...current, used: current.limit } : current
          );
        }
        // A 403 (not Pro) or 429 (allowance spent) carries the server's own reason.
        const reason =
          caught instanceof Error && caught.message && caught.message !== 'Request failed.'
            ? caught.message
            : FAMILIAR_ERROR_FALLBACK;
        const replyMessage: FamiliarMessage = {
          id: nextId(),
          role: 'assistant',
          content: reason,
          isError: true,
        };
        await showReply(replyMessage);
      } finally {
        setIsSending(false);
        sendingRef.current = false;
      }
    },
    // showReply only touches setters, so it never goes stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draft, isSending, userId, hasConsent, queryClient, history]
  );

  return (
    <FamiliarChatContext.Provider
      value={{
        messages,
        draft,
        setDraft,
        isSending,
        isLowBalance: isFamiliarBalanceLow(usage),
        energy: familiarEnergy(usage),
        send: () => void send(),
        sendText: (text: string) => void send(text),
        bubble,
        dismissBubble,
        utterance,
        hasConsent,
        needsConsent: isConsentKnown && !hasConsent,
        isVoiceOn,
        setVoiceOn,
        say,
        prepare,
        exclaim,
        greet,
        isChatOpen,
        setChatOpen,
        isChatClosing,
        setChatClosing,
        isElsewhere,
        setElsewhere,
        isComingHome,
        setComingHome,
        setHomeSpotMeasure,
        measureHomeSpot,
      }}>
      {children}
    </FamiliarChatContext.Provider>
  );
}

export function useFamiliarChat() {
  const context = useContext(FamiliarChatContext);
  if (!context) throw new Error('useFamiliarChat must be used inside FamiliarChatProvider');
  return context;
}
