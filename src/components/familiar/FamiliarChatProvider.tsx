import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from '@/auth/AuthProvider';
import { ApiError } from '@/lib/api';
import {
  FAMILIAR_ERROR_FALLBACK,
  familiarEnergy,
  getFamiliarUsage,
  isFamiliarBalanceLow,
  sendFamiliarMessage,
  type FamiliarChatResult,
  hasFamiliarAccess,
  type FamiliarChatTurn,
  type FamiliarExpression,
} from '@/lib/familiar';
import { useFamiliarConsent } from '@/lib/familiarConsent';
import { queryKeys } from '@/lib/queries';

/*
 * The familiar conversation, after ksetaria-web's FamiliarChatProvider. One
 * transcript for the whole signed-in app, so it survives moving between pages.
 * The web keeps it for the browser tab; here it lasts until the app is closed
 * or the user signs out.
 *
 * It also carries what the familiar says on Home: the last reply,
 * or a line of its own (`say`), shown in its speech bubble, and an
 * `utterance` it can be animated speaking.
 */

/** How many turns go back to the API as context. */
const MAX_HISTORY_MESSAGES = 20;
/** Stops a long conversation from growing without bound. */
const MAX_MESSAGES = 60;

/** A line the familiar says, and the face it says it with. */
export type FamiliarUtterance = {
  id: string;
  content: string;
  expression: FamiliarExpression;
};

export type FamiliarMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  isError?: boolean;
  /** Its line on opening the chat: shown, but not sent back to the API as context. */
  isGreeting?: boolean;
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
  /** The last thing the familiar said and the face it said it with, for it to be animated saying. */
  utterance: FamiliarUtterance | null;
  /** Whether the user lets it use OpenAI (lib/familiarConsent). */
  hasConsent: boolean;
  /** Whether the chat should ask for that leave now. */
  needsConsent: boolean;
  /** A line of its own, kept out of the chat; never interrupts. Returns whether it spoke. */
  say: (text: string, expression?: FamiliarExpression) => boolean;
  /**
   * Its cry when tapped: said at once, over whatever it was saying, in the Home
   * bubble unless the chat is open (there only her face shows it).
   */
  exclaim: (text: string, expression?: FamiliarExpression) => void;
  /** Its line as the chat opens, at the end of the conversation. */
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
  // Her replies are OpenAI's: without the user's leave she only shows her own
  // lines, and nothing is sent.
  const { isGiven: hasConsent, isKnown: isConsentKnown } = useFamiliarConsent();
  const queryClient = useQueryClient();

  const [messages, setMessages] = useState<FamiliarMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [usage, setUsage] = useState<FamiliarChatResult['usage'] | null>(null);
  const [history, setHistory] = useState<FamiliarChatTurn[]>([]);
  const [bubble, setBubbleState] = useState<FamiliarMessage | null>(null);
  const [utterance, setUtterance] = useState<FamiliarChatValue['utterance']>(null);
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
        sendingRef.current || chatOpenRef.current || elsewhereRef.current || bubbleRef.current;
      if (!content || isBusy) return false;
      const line: FamiliarMessage = { id: nextId(), role: 'assistant', content };
      setBubble(line);
      setUtterance({ id: line.id, content, expression });
      return true;
    },
    [setBubble]
  );

  const exclaim = useCallback(
    (text: string, expression: FamiliarExpression = 'normal') => {
      const content = String(text ?? '').trim();
      if (!content) return;
      const line: FamiliarMessage = { id: nextId(), role: 'assistant', content };
      if (!chatOpenRef.current) setBubble(line);
      setUtterance({ id: line.id, content, expression });
    },
    [setBubble]
  );

  // One greeting per opening: an earlier one with nothing said since is replaced.
  const greet = useCallback((text: string) => {
    const content = String(text ?? '').trim();
    // Opened by "Qurinoa, ..." the question is already on its way: no greeting over it.
    if (!content || sendingRef.current) return;
    const line: FamiliarMessage = { id: nextId(), role: 'assistant', content, isGreeting: true };
    setMessages((current) =>
      [...(current.at(-1)?.isGreeting ? current.slice(0, -1) : current), line].slice(-MAX_MESSAGES)
    );
    setUtterance({ id: line.id, content, expression: 'normal' });
  }, []);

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

  // Into the chat, and the Home bubble when the chat isn't open to show it.
  const showReply = (reply: FamiliarMessage) => {
    append(reply);
    if (!chatOpenRef.current) setBubble(reply);
    setUtterance({ id: reply.id, content: reply.content, expression: 'normal' });
  };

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

      try {
        const result = await sendFamiliarMessage(userId, text, history);
        const reply = String(result?.reply ?? '').trim() || FAMILIAR_ERROR_FALLBACK;
        setUsage(result?.usage ?? null);
        const replyMessage: FamiliarMessage = { id: nextId(), role: 'assistant', content: reply };
        showReply(replyMessage);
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
        showReply(replyMessage);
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
        say,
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
