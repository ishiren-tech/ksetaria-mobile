import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { ReminderAlarms } from '../../../modules/ksetaria-alarms';
import { useFamiliarChat, type SpotRect } from '@/components/familiar/FamiliarChatProvider';
import { useFocusTimer, type FocusPhase } from '@/lib/focusTimer';

/*
 * The focus session, kept by the app shell rather than by its card: closing
 * the card (or moving between pages) leaves a session running, and the round
 * still buzzes as it ends. Nothing is saved; it lasts while the app is open.
 * The time starts at 00:00 each time the page opens with no session on.
 */

/** How long she laughs when a round ends. */
const CHEER_MS = 2600;

type FocusValue = {
  isOpen: boolean;
  /** Where the familiar stood on Home as the page opened, to fly her from. */
  from: SpotRect | null;
  openFocus: () => void;
  closeFocus: () => void;
  hours: number;
  minutes: number;
  seconds: number;
  setHours: (hours: number) => void;
  setMinutes: (minutes: number) => void;
  setSeconds: (seconds: number) => void;
  /** Round after round until stopped; not with circles set. */
  repeat: boolean;
  setRepeat: (repeat: boolean) => void;
  /** How many rounds (circles) in all, 0 when not set; not with Repeat on. */
  rounds: number;
  setRounds: (rounds: number) => void;
  /** The length picked, in seconds. */
  totalSeconds: number;
  phase: FocusPhase;
  round: number;
  remainingMs: number;
  /** How much of the round has gone, 0 to 1. */
  elapsed: number;
  /** A round has just ended. */
  cheering: boolean;
  /** The session has just ended, everything back to its defaults. */
  finished: boolean;
  start: () => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
};

const FocusContext = createContext<FocusValue | null>(null);

export function useFocus(): FocusValue {
  const value = useContext(FocusContext);
  if (!value) throw new Error('useFocus must be used inside FocusProvider');
  return value;
}

export function FocusProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  // A session lives only while the app runs: any Focus alarms still set are
  // from one that was closed or killed, so they go as the app starts.
  useEffect(() => ReminderAlarms.clearFocus(), []);
  const [from, setFrom] = useState<SpotRect | null>(null);
  const { measureHomeSpot } = useFamiliarChat();
  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [repeat, setRepeat] = useState(false);
  const [rounds, setRounds] = useState(0);
  const totalSeconds = hours * 3600 + minutes * 60 + seconds;
  const durationMs = totalSeconds * 1000;

  const [cheering, setCheering] = useState(false);
  // The session has just ended: said for as long as she laughs.
  const [finished, setFinished] = useState(false);
  const cheerTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(cheerTimer.current), []);
  const onRoundEnd = useCallback(() => {
    setCheering(true);
    clearTimeout(cheerTimer.current);
    cheerTimer.current = setTimeout(() => {
      setCheering(false);
      setFinished(false);
    }, CHEER_MS);
  }, []);

  // Everything as it starts: 00:00, Repeat off, no circles.
  const toDefaults = useCallback(() => {
    setHours(0);
    setMinutes(0);
    setSeconds(0);
    setRepeat(false);
    setRounds(0);
  }, []);

  // No more circles: the session is over, so back to the defaults, with a
  // word of it while she laughs.
  const onFinish = useCallback(() => {
    toDefaults();
    setFinished(true);
  }, [toDefaults]);

  const { phase, round, remainingMs, start, pause, resume, reset } = useFocusTimer({
    durationMs,
    repeat,
    rounds,
    onRoundEnd,
    onFinish,
  });
  const openFocus = useCallback(() => {
    // No session on: start from the defaults.
    if (phase === 'idle') toDefaults();
    void measureHomeSpot().then((spot) => {
      setFrom(spot);
      setOpen(true);
    });
  }, [phase, measureHomeSpot, toDefaults]);
  const closeFocus = useCallback(() => setOpen(false), []);

  const value = useMemo<FocusValue>(
    () => ({
      isOpen,
      from,
      openFocus,
      closeFocus,
      hours,
      minutes,
      seconds,
      setHours,
      setMinutes,
      setSeconds,
      repeat,
      setRepeat,
      rounds,
      setRounds,
      totalSeconds,
      phase,
      round,
      remainingMs,
      elapsed: durationMs > 0 ? 1 - remainingMs / durationMs : 0,
      cheering,
      finished,
      start,
      pause,
      resume,
      reset,
    }),
    [
      isOpen,
      from,
      openFocus,
      closeFocus,
      hours,
      minutes,
      seconds,
      repeat,
      rounds,
      totalSeconds,
      durationMs,
      phase,
      round,
      remainingMs,
      cheering,
      finished,
      start,
      pause,
      resume,
      reset,
    ]
  );

  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>;
}
